import { appendFileSync } from "node:fs";
import { test, type Browser, type Page } from "@playwright/test";
import {
  COMPUTADORA,
  TELEFONO,
  comoResidente,
  contexto,
  escenario,
  sinAviso,
  type Escenario,
} from "./apoyo/otro-paciente";
import { clienteAnonimo, haySupabase, psql } from "./apoyo/supabase";

/**
 * Cuánto tarda en abrir Resumen de piso, para comparar dos versiones (los comandos, en
 * docs/especificacion/entrada-de-piso.md). Corre solo con MEDIR_ENTRADA=<nombre de la versión>; con
 * MEDIR_SALIDA=<archivo> agrega un renglón JSON por caso. MEDIR_TOMAS: cuántas (12); la primera no
 * cuenta. Por cada una: recargar (`recarga`), tocar «Resumen» desde el censo (`toque`), y cuántas
 * consultas hizo la app a la base en la recarga (`consultas`). Veinte pacientes, datos ficticios.
 */
const VERSION = process.env.MEDIR_ENTRADA;
test.skip(!process.env.MEDIR_ENTRADA || !haySupabase, "solo con MEDIR_ENTRADA");
test.describe.configure({ timeout: 600_000, mode: "serial" });

const TOMAS = Number(process.env.MEDIR_TOMAS ?? 12);
const CAMAS = "ABCDEFGHIJKLMNOPQRST";
const TIPOS = ["solicitar_ambulancia", "curacion", "transfundir", "ecg", "rx_control"];

const mediana = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const consultas = () =>
  Number(
    psql(`select coalesce(sum(s.calls), 0) from extensions.pg_stat_statements s
            join pg_roles r on r.oid = s.userid where r.rolname in ('authenticated', 'anon', 'service_role')`),
  );

/** Espera a que el tablero se vea completo (el último bloque de la pantalla) y a que se pinte. */
const seVe = (page: Page) =>
  page.waitForFunction(
    () => {
      const w = window as unknown as { __visto?: number };
      const t = document.querySelector("[data-tablero] [data-seccion=salidas]");
      const cargando = [...document.querySelectorAll("[aria-busy=true]")].some((e) =>
        e.checkVisibility(),
      );
      if (location.pathname !== "/hoy" || !t?.checkVisibility() || cargando) return false;
      w.__visto ??= performance.now();
      return true;
    },
    null,
    { polling: "raf", timeout: 60_000 },
  );

async function medir(page: Page) {
  const recarga: number[] = [];
  const toque: number[] = [];
  const cuantas: number[] = [];
  for (let i = 0; i <= TOMAS; i++) {
    const antes = consultas();
    await page.goto("/hoy", { waitUntil: "commit" });
    await seVe(page);
    recarga.push(await page.evaluate(() => (window as unknown as { __visto: number }).__visto));
    // Que terminen las precargas y lo que se lee aparte: también son viajes de abrir la pantalla.
    await page.waitForTimeout(1_500);
    cuantas.push(consultas() - antes);
    if (i === 0) await sinAviso(page);

    // De un documento nuevo, para que Resumen no salga de la memoria de la pestaña.
    await page.goto("/censo");
    await page.waitForTimeout(1_500);
    const enlace = page.locator('a[href="/hoy"]').filter({ visible: true }).first();
    await page.evaluate(() =>
      addEventListener(
        "click",
        () => ((window as unknown as { __toque: number }).__toque = performance.now()),
        { capture: true, once: true },
      ),
    );
    await enlace.click({ noWaitAfter: true });
    await seVe(page);
    toque.push(
      await page.evaluate(() => {
        const w = window as unknown as { __visto: number; __toque: number };
        return w.__visto - w.__toque;
      }),
    );
  }
  const de = (a: number[]) => {
    const b = a.slice(1).map(Math.round);
    return { mediana: mediana(b), menor: Math.min(...b), mayor: Math.max(...b) };
  };
  return { recarga: de(recarga), toque: de(toque), consultas: de(cuantas) };
}

async function comoJefe(browser: Browser, e: Escenario, v: typeof COMPUTADORA) {
  const page = await contexto(browser, v);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(e.j.correo);
  await page.getByLabel("Contraseña").fill(e.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/jefatura$/);
  return page;
}

test("abrir Resumen de piso", async ({ browser }) => {
  const e = await escenario(
    [...CAMAS].map((_, n) => TIPOS[n % TIPOS.length]),
    undefined,
    CAMAS,
  );
  const jefe = clienteAnonimo();
  await jefe.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  for (const p of e.pacientes.slice(0, 2)) {
    const r = await jefe.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: p.pendiente });
    if (r.error) throw new Error(r.error.message);
  }
  for (const [quien, entrar] of [
    ["residente", comoResidente],
    ["jefe", comoJefe],
  ] as const)
    for (const [aparato, v, lento] of [
      ["computadora", COMPUTADORA, 1],
      ["teléfono", TELEFONO, 4],
    ] as const) {
      const page = await entrar(browser, e, v);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: lento });
      const m = { version: VERSION, quien, aparato, ...(await medir(page)) };
      const renglon = JSON.stringify(m);
      console.log(renglon);
      if (process.env.MEDIR_SALIDA) appendFileSync(process.env.MEDIR_SALIDA, `${renglon}\n`);
      await page.context().close();
    }
});
