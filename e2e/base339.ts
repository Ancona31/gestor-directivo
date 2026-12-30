import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

export const COMPUTADORA = { width: 1440, height: 900 };
export const TELEFONO = { width: 390, height: 844 };
export const IPAD = { width: 820, height: 1180 };
export const EN_VIVO = { timeout: 30_000 };

/** Pacientes en 301, 302, 303…, cada uno con un solo pendiente abierto del mismo tipo. */
export async function escenario(tipo: string | string[], texto?: string, letras = "ABC") {
  const s = Math.random().toString(16).slice(2, 8);
  const otro = `Residente Dos ${s}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otro, grado: "R1", guardia: "A" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const otra = await dispositivoDe(j.servicioId, otro);
  const pedir = async (de: typeof d, fn: string, args: object) => {
    const r = await de.schema("app").rpc(fn as never, args as never);
    if (r.error) throw new Error(`${fn}: ${r.error.message}`);
    return r.data as unknown;
  };
  const pacientes: { id: string; nombre: string; pendiente: string }[] = [];
  for (const [n, letra] of [...letras].entries()) {
    const nombre = `Paciente Prueba ${letra} ${s}`;
    const r = await pedir(d, "fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1968OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "izquierdo",
      p_cama: `30${n + 1}`,
      p_requiere_protocolo: false,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    });
    const id = (r as { estancia_id: string }).estancia_id;
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
           where estancia_id = '${id}' and estado = 'abierto'`);
    const p = await pedir(d, "fn_crear_pendiente", {
      p_estancia: id,
      p_tipo: Array.isArray(tipo) ? tipo[n] : tipo,
      ...(texto ? { p_descripcion: texto } : {}),
    });
    pacientes.push({ id, nombre, pendiente: (p as { id: string }).id });
  }
  const egresar = (n: number) =>
    pedir(otra, "fn_egresar_censo", {
      p_estancia: pacientes[n].id,
      p_tipo: "alta",
      p_medio: "propios_medios",
      p_pendientes: "no_aplican",
    });
  const estado = (n: number) =>
    psql(`select estado from public.pendientes where id = '${pacientes[n].pendiente}'`);
  /** Los abiertos del paciente, sin el sembrado. */
  const agregados = (n: number) =>
    psql(`select coalesce(string_agg(descripcion, ','), '') from public.pendientes
           where estancia_id = '${pacientes[n].id}' and estado = 'abierto' and id <> '${pacientes[n].pendiente}'`);
  const resolverOtro = (n: number) => pedir(otra, "fn_resolver_pendiente", { p_pendiente: pacientes[n].pendiente });
  /** Todo lo de cada paciente. */
  const foto = () => pacientes.map((p) => psql(`select concat_ws(' | ', e.estado,
     (select string_agg(tipo||':'||estado||':'||coalesce(descripcion,''), ',' order by creado_en,id) from public.pendientes where estancia_id=e.id and cierre_decision is distinct from 'no_aplica'),
     'tomas='||(select count(*) from public.pendiente_tomas t join public.pendientes q on q.id=t.pendiente_id where q.estancia_id=e.id),
     'soltadas='||coalesce((select string_agg(soltada_motivo::text, ',') from public.pendiente_tomas t join public.pendientes q on q.id=t.pendiente_id where q.estancia_id=e.id),''),
     'aplaz='||(select count(*) from public.pendiente_aplazamientos a join public.pendientes q on q.id=a.pendiente_id where q.estancia_id=e.id),
     'vistos='||(select count(*) from public.pase_vistos v where v.estancia_id=e.id)) from public.estancias e where e.id='${p.id}'`));
  return { s, j, d, otra, otro, pedir, foto, resolverOtro, pacientes, egresar, estado, agregados };
}
export type Escenario = Awaited<ReturnType<typeof escenario>>;

export async function contexto(browser: Browser, viewport: { width: number; height: number }) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport !== COMPUTADORA,
    isMobile: viewport === TELEFONO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  return page;
}
export async function comoResidente(browser: Browser, e: Escenario, viewport = COMPUTADORA) {
  const page = await contexto(browser, viewport);
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}
export async function sinAviso(page: Page) {
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
}

/** El modo pendientes en computadora, con la tanda de las tres ambulancias empezada. */
export async function mesaConTanda(browser: Browser, e: Escenario) {
  const page = await comoResidente(browser, e);
  await page.goto("/pendientes?vista=modo");
  const mesa = page.locator("[data-modo-escritorio]");
  await expect(mesa.locator("[data-propuesta]")).toContainText("Solicitar ambulancias (3)");
  const empezar = mesa.locator("[data-caja=mio] [data-empezar]");
  await esperarHidratacion(empezar);
  await empezar.click();
  await expect(mesa.locator("[data-caja=mio]")).toContainText("Lo mío, en curso · ", EN_VIVO);
  await expect(mesa.locator("[data-hacer]")).toBeEnabled();
  await page.waitForTimeout(1_000);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  return { page, mesa };
}

export async function aPendientes(browser: Browser, e: Escenario, viewport: typeof COMPUTADORA) {
  const page = await comoResidente(browser, e, viewport);
  await page.goto("/pendientes");
  await sinAviso(page);
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
  await expect(todos).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(2_500); // el canal ya escucha
  return page;
}

/** Un dedo de verdad en el carrusel de Pendientes, a la altura `y`. */
export async function dedoEn(page: Page, y: number) {
  const cdp = await page.context().newCDPSession(page);
  const mandar = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  return {
    poner: (x: number) => mandar("touchStart", x),
    soltar: () => mandar("touchEnd"),
    async mover(de: number, a: number) {
      for (let x = de; x >= a; x -= 15) {
        await mandar("touchMove", x);
        await page.waitForTimeout(16);
      }
    },
  };
}


import { appendFileSync } from "node:fs";
/** Dónde quedan los resultados (.jsonl). */
export const R = process.env.SALIDA ?? ".";
export const anota = (arch: string, o: object) => { const l = JSON.stringify(o); appendFileSync(`${R}/${arch}-${process.env.COPIA ?? "copia"}.jsonl`, l + "\n"); console.log(l); };
/** Qué cambió en los demás (índices distintos de `menos`). */
export const cambios = (a: string[], b: string[], menos: number[] = []) => a.flatMap((x, i) => (menos.includes(i) || x === b[i] ? [] : [`${"ABCDEFG"[i]}: ${x} => ${b[i]}`]));
export const dialogo = (page: Page) => page.evaluate(() => [...document.querySelectorAll("dialog[open]")].map((x) => (x as HTMLElement).innerText.replace(/\s+/g, " ").slice(0, 160)).join(" ## "));
