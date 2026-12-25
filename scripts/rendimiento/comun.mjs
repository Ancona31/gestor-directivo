// Lo que comparten los guiones de medición. Todo corre contra 127.0.0.1; no hay forma de apuntarlo
// a otro lugar.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "@playwright/test";

export const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
export const SALIDA = fileURLToPath(new URL("./.salida/", import.meta.url));
export const APP = "http://127.0.0.1:3101";
const INTERMEDIARIO = "55001";
const TURNO = `${SALIDA}turno`;

process.loadEnvFile(`${RAIZ}.env.local`);
if (!/^http:\/\/(127\.0\.0\.1|localhost):54321/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""))
  throw new Error("Estos guiones solo corren contra el Supabase local (npm run supabase:local).");

export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Consulta a la base local como postgres; devuelve texto (columnas con |). */
export const psql = (consulta) =>
  execFileSync(
    "psql",
    ["-h", "127.0.0.1", "-p", "54322", "-U", "postgres", "-X", "-qAt"].concat([
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      consulta,
      "postgres",
    ]),
    { env: { ...process.env, PGPASSWORD: "postgres" }, encoding: "utf8" },
  ).trim();

/** Latencia que se agrega a cada viaje a Supabase: 15 = base cerca, 80 = base lejos. */
export const latencia = (ms) => writeFileSync(`${SALIDA}latencia`, String(ms));

/** El servicio con más internados: ahí se mide. */
export const servicio = () =>
  psql(`select servicio_id from estancias where egreso_en is null
         group by 1 order by count(*) desc limit 1`);

/** Personas activas de ese servicio, por tipo ('residente', 'medico_base'…). */
export const personas = (tipo) =>
  psql(`select nombre_completo from personal
         where activo and tipo = '${tipo}' and servicio_id = '${servicio()}' order by 1`)
    .split("\n")
    .filter(Boolean);

const mbps = (baja, sube, espera) => ({
  offline: false,
  latency: espera,
  downloadThroughput: (baja * 1e6) / 8,
  uploadThroughput: (sube * 1e6) / 8,
});

/** Equipos simulados. cpu = cuántas veces más lento que esta máquina. */
export const EQUIPOS = {
  computadora: { contexto: { viewport: { width: 1440, height: 900 } }, cpu: 1 },
  computadora_hospital: {
    contexto: { viewport: { width: 1366, height: 768 } },
    cpu: 4,
    red: mbps(10, 3, 40),
  },
  iphone: { contexto: devices["iPhone 15"], cpu: 2, red: mbps(12, 4, 60) },
  android_medio: { contexto: devices["Pixel 7"], cpu: 4, red: mbps(12, 4, 60) },
  android_basico: { contexto: devices["Galaxy S9+"], cpu: 6, red: mbps(1.6, 0.75, 150) },
};

/** Los apoyos de las pruebas E2E (enlaces, dispositivos), que ya se niegan a salir de local. */
export const apoyo = () => import("../../e2e/apoyo/supabase.ts");

export const lanzar = () => chromium.launch();

/**
 * Entra a Argus en un contexto propio. quien: 'jefe', el nombre completo de una persona, o una
 * función (página) => … que entra por su cuenta.
 * Devuelve { page, ctx, pedidos, ip }: pedidos = lo que la pestaña le pide a Argus; ip = la dirección
 * ficticia que separa sus viajes de los de los demás (ver viajes()).
 */
export async function sesion(navegador, quien = "jefe", equipo = "computadora") {
  const perfil = EQUIPOS[equipo];
  if (!perfil) throw new Error(`Equipo desconocido: ${equipo} (${Object.keys(EQUIPOS)})`);
  const contexto = { ...perfil.contexto };
  delete contexto.defaultBrowserType;
  // Una dirección por sesión: el límite de intentos por IP no estorba y sus viajes se reconocen.
  const par = () => randomBytes(2).toString("hex");
  const ip = `2001:db8:${par()}:${par()}::1`;
  const ctx = await navegador.newContext({
    ...contexto,
    baseURL: APP,
    extraHTTPHeaders: { "x-forwarded-for": ip },
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  if (typeof quien === "function") await quien(page);
  else if (quien === "jefe") {
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill("jefe.staging@ejemplo.invalid");
    await page.getByLabel("Contraseña").fill(readFileSync(`${SALIDA}contrasena`, "utf8"));
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/(jefatura|proteger|hoy)/, { timeout: 45000 });
  } else {
    const enlace = await (await apoyo()).crearEnlacePersona(servicio(), quien);
    await page.goto(`/e/${enlace}`);
    await page.waitForURL((u) => !u.pathname.startsWith("/e/"), { timeout: 45000 });
  }
  const pedidos = [];
  page.on("request", (r) => {
    const c = r.headers();
    const u = new URL(r.url());
    if (u.pathname.startsWith("/_next/static")) return;
    const tipo = c["next-action"]
      ? "accion"
      : c["next-router-prefetch"]
        ? "precarga"
        : c.rsc
          ? "pantalla"
          : u.port === INTERMEDIARIO
            ? "directo"
            : r.resourceType();
    const p = { inicio: Date.now(), tipo, ruta: u.pathname, accion: accion(c["next-action"]) };
    pedidos.push(p);
    r.response()
      .then(async (s) => {
        p.estado = s?.status();
        await s?.finished();
        p.fin = Date.now();
      })
      .catch(() => {
        p.fin = Date.now();
        p.fallo = true;
      });
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  if (perfil.red) await cdp.send("Network.emulateNetworkConditions", perfil.red);
  if (perfil.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: perfil.cpu });
  return { page, ctx, pedidos, ip };
}

/** Nombre de una acción del servidor a partir de su id, según lo compilado. */
let acciones;
function accion(id) {
  if (!id) return undefined;
  acciones ??= JSON.parse(
    readFileSync(`${RAIZ}.next/server/server-reference-manifest.json`, "utf8"),
  ).node;
  return acciones[id]?.exportedName ?? id.slice(0, 8);
}

/**
 * Viajes a Supabase entre dos Date.now(). cadena = cuántos esperaron uno tras otro; por = cuántas
 * veces se leyó cada cosa. Con `ip`, solo los de esa sesión; sin ella, los de todas las abiertas.
 */
export function viajes(desde, hasta = Date.now(), ip = null) {
  const lista = readFileSync(`${SALIDA}viajes.jsonl`, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((v) => v.inicio >= desde && v.inicio <= hasta && (!ip || v.quien === ip))
    .sort((a, b) => a.fin - b.fin);
  let fin = 0;
  let cadena = 0;
  const por = {};
  for (const v of lista) {
    if (v.inicio >= fin) {
      cadena++;
      fin = v.fin;
    }
    const nombre = v.ruta.replace(/^\/rest\/v1\/(rpc\/)?/, "");
    por[nombre] = (por[nombre] ?? 0) + 1;
  }
  const kb = Math.round(lista.reduce((a, v) => a + v.baja, 0) / 1024);
  const errores = lista.filter((v) => v.estado >= 400).length;
  return { total: lista.length, cadena, kb, errores, por, lista };
}

export const mediana = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** "util 840 [769–1022] · viajes 28 [28–30]": mediana y extremos de cada campo. */
export const resumen = (tomas, campos) =>
  campos
    .map((c) => {
      const v = tomas.map((t) => t[c]).filter((x) => Number.isFinite(x));
      return v.length
        ? `${c} ${mediana(v)} [${Math.min(...v)}–${Math.max(...v)}]`
        : `${c} sin dato`;
    })
    .join(" · ");

/** Cierra los avisos que tapan la pantalla al entrar. */
export async function cerrarAvisos(page) {
  for (let i = 0; i < 4; i++) {
    for (const name of ["Enterado", "Ahora no", "Entendido"]) {
      const b = page.getByRole("button", { name, exact: true }).first();
      if (await b.isVisible().catch(() => false)) await b.click().catch(() => {});
    }
    await dormir(250);
  }
}

/**
 * Mide en la página desde el toque: hace `tocar` y espera a que `listo` (en la página) se cumpla.
 * ms = hasta que se cumple; acuse = hasta el primer cambio que se ve (botón ocupado, opción
 * marcada…).
 */
export async function desdeElToque(page, tocar, listo, dato, timeout = 20000) {
  await page.evaluate(() => {
    window.__toque = 0;
    window.__acuse = NaN;
    const cambio = new MutationObserver(() => {
      if (!window.__toque) return;
      window.__acuse = Date.now();
      cambio.disconnect();
    });
    cambio.observe(document, {
      subtree: true,
      childList: true,
      attributeFilter: ["class", "style", "disabled", "aria-busy", "aria-pressed", "aria-checked"],
    });
    const anota = () => (window.__toque ||= Date.now());
    for (const e of ["pointerup", "click", "keydown"])
      addEventListener(e, anota, { capture: true, once: true });
  });
  await tocar();
  const fin = await page
    .waitForFunction(listo, dato, { polling: "raf", timeout })
    .then(() => page.evaluate(() => Date.now()))
    .catch(() => NaN);
  const [inicio, acuse] = await page.evaluate(() => [window.__toque, window.__acuse]);
  return { inicio, ms: fin - inicio, acuse: acuse - inicio };
}

/** Anota, desde el siguiente toque, cuándo la hoja tocada suelta la pantalla y cuándo deja de verse. */
export const vigilarHoja = (page) =>
  page.evaluate(() => {
    const h = (window.__hoja = { cede: NaN, fuera: NaN });
    const alTocar = (e) => {
      const toque = Date.now();
      const hoja = e.target.closest("dialog");
      const mirar = () => {
        const va = Date.now() - toque;
        const seFue = !hoja.isConnected || !hoja.open;
        if (Number.isNaN(h.cede) && (seFue || hoja.inert)) h.cede = va;
        if (seFue || Number(getComputedStyle(hoja.firstElementChild ?? hoja).opacity) < 0.05)
          h.fuera = va;
        else if (va < 10000) requestAnimationFrame(mirar);
      };
      mirar();
    };
    addEventListener("click", alTocar, { capture: true, once: true });
  });

/** Lecturas de fondo que no son parte de lo que se tocó. */
const FONDO = /canal|version|prioritar|carga/i;

/** Espera a que las acciones que pidió la pestaña desde `inicio` terminen; devuelve cuáles fueron. */
export async function calma(pedidos, inicio, quieta = 700, maximo = 30000) {
  const limite = Date.now() + maximo;
  const suyas = () =>
    pedidos.filter((p) => p.inicio >= inicio && p.tipo === "accion" && !FONDO.test(p.accion));
  while (Date.now() < limite) {
    const s = suyas();
    const ultima = Math.max(inicio, ...s.map((p) => p.fin ?? Date.now()));
    if (Date.now() - ultima > quieta) break;
    await dormir(50);
  }
  return suyas();
}

/**
 * En «Mi servicio» del jefe, ya abierto: deja a la vista una cirugía programada. La demo no trae para
 * la semana que sigue: se programa una externa, que ya trae sus códigos.
 */
export async function cirugiaALaVista(page) {
  const a = (s) => page.locator(s).filter({ visible: true }).first();
  await a("[data-ms-siguiente]").click();
  await dormir(2000);
  const chips = page.locator("[data-ms-arrastrable^='chip:']");
  if (!(await chips.count())) {
    await a("[data-ms-libre]").click();
    const hoja = page.locator("dialog[open]").last();
    await hoja
      .getByRole("button", { name: / · Externa/ })
      .first()
      .click();
    await chips.first().waitFor();
    await page.waitForFunction(() => !document.querySelector("[data-ms-guardando]"));
    await dormir(3000);
  }
  return chips.first();
}

/** Abre la tarjeta del enésimo paciente del censo (en computadora) y mide desde el toque. */
export const abrirPaciente = (page, n) =>
  desdeElToque(
    page,
    () => page.locator("tr[data-clave] td[data-columna=edad]").nth(n).click(),
    () => !!document.querySelector("dialog[data-tarjeta-paciente][open]"),
  );

/**
 * Corre un guion y al final deja la latencia en 0. De uno en uno: dos a la vez se quitan la sesión
 * (cada enlace nuevo de una persona cierra el anterior) y mezclan sus viajes.
 */
export async function correr(guion) {
  const otro = Number(existsSync(TURNO) && readFileSync(TURNO, "utf8"));
  if (otro && existsSync(`/proc/${otro}`)) {
    console.error(
      `✗ Ya hay otro guion de medición corriendo (proceso ${otro}). Espera a que termine.`,
    );
    process.exit(1);
  }
  writeFileSync(TURNO, String(process.pid));
  await fetch(`${APP}/api/salud`).catch(() => {
    console.error("✗ La app no está arriba. Corre: scripts/rendimiento/montar.sh arrancar");
    process.exit(1);
  });
  const navegador = await lanzar();
  let salida = 0;
  try {
    await guion(navegador);
  } catch (e) {
    console.error(e);
    salida = 1;
  }
  latencia(0);
  writeFileSync(TURNO, "");
  await navegador.close();
  process.exit(salida);
}
