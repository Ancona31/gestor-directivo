import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, devices, expect, test, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Capturas de h1 (prioritarios del jefe, 0380): franja de Resumen de piso (tarjeta «Ahora»), cola
 * desplegada, hoja de aviso con «Enterado», ficha, censo, entrega de guardia y «Mis prioritarios»
 * del tablero; 390 y 1280 px, modo claro. Datos ficticios propios (no la demo). Solo con
 * CAPTURAS_H1=1. Van a docs/capturas/h1-prioritarios-del-jefe/.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_H1, "Solo con CAPTURAS_H1=1");
test.describe.configure({ mode: "serial" });
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/h1-prioritarios-del-jefe");
const SHELL_LOCAL = "/opt/pw-browsers/chromium_headless_shell";
const nss = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: completa });
}

function atrasar(prioridadId: string, minutos: number) {
  psql(`begin;
        alter table public.pendiente_prioridades disable trigger fija;
        alter table public.pendiente_tomas disable trigger fija;
        update public.pendiente_prioridades set marcada_en = marcada_en - make_interval(mins => ${minutos})
         where id = '${prioridadId}';
        update public.pendiente_tomas t set tomada_en = tomada_en - make_interval(mins => ${Math.floor(minutos / 2)})
          from public.pendiente_prioridades p where p.id = '${prioridadId}' and t.pendiente_id = p.pendiente_id;
        alter table public.pendiente_prioridades enable trigger fija;
        alter table public.pendiente_tomas enable trigger fija;
        commit;`);
}

/** Tres pacientes con un prioritario cada uno: libre (54 min), tomado por Dos, «no se pudo» de Tres. */
async function escenario() {
  const s = Math.random().toString(16).slice(2, 8);
  const dos = `Mariana Pech Dzib ${s}`;
  const tres = `Jorge Canché Ek ${s}`;
  const j = await sembrarJefatura({
    otrosResidentes: [
      { nombre: dos, grado: "R1", guardia: "A" },
      { nombre: tres, grado: "R3", guardia: "B" },
    ],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const jefe = clienteAnonimo();
  await jefe.auth.signInWithPassword({ email: j.correo, password: j.contrasena });
  const pacientes = [
    ["Pedro Ku Canché", "308", "Interconsulta a Hematología"],
    ["Rosa Uc Pool", "311", "Llamar a banco de sangre: 2 paquetes"],
    ["Felipe May Tun", "315", "Recabar consentimiento con la familia"],
  ] as const;
  const ids: { estancia: string; prioridad: string }[] = [];
  for (const [nombre, cama, texto] of pacientes) {
    const r = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_diagnostico_cie10: "T14.2",
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: `${nombre} ${s}`,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1950OR",
      p_diagnostico_texto: "Fractura de cadera derecha",
      p_cama: `${cama}-${s.slice(0, 2)}`,
    });
    const estancia = (r.data as { estancia_id: string }).estancia_id;
    const p = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: "otro",
      p_descripcion: texto,
    });
    ids.push({ estancia, prioridad: (p.data as { id: string }).id });
  }
  const marcar = async (pendiente: string, para?: string, nota?: string) => {
    const r = await jefe.schema("app").rpc("fn_prioridad_marcar", {
      p_pendiente: pendiente,
      ...(para ? { p_para: await idDe(j.servicioId, para) } : {}),
      ...(nota ? { p_nota: nota } : {}),
    });
    if (r.error) throw new Error(r.error.message);
    return (r.data as { prioridad_id: string }).prioridad_id;
  };
  const p1 = await marcar(ids[0].prioridad, undefined, "antes del pase");
  const p2 = await marcar(ids[1].prioridad, dos);
  const p3 = await marcar(ids[2].prioridad, tres);
  await (
    await dispositivoDe(j.servicioId, dos)
  )
    .schema("app")
    .rpc("fn_prioridad_tomar", { p_prioridad: p2 });
  const t = await dispositivoDe(j.servicioId, tres);
  await t.schema("app").rpc("fn_prioridad_tomar", { p_prioridad: p3 });
  await t.schema("app").rpc("fn_prioridad_no_se_pudo", {
    p_prioridad: p3,
    p_motivo: "falta_material",
    p_nota: "sin formato en el piso",
  });
  atrasar(p1, 54);
  atrasar(p2, 31);
  atrasar(p3, 12);
  return { j, paciente: `${pacientes[0][0]} ${s}`, estancia: ids[0].estancia };
}

async function contexto(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function capturas(ancho: number, j: Jefatura, paciente: string, estancia: string) {
  const navegador = await chromium.launch({
    executablePath: !process.env.CI ? SHELL_LOCAL : undefined,
  });
  const sfx = ancho < 600 ? "telefono-390" : "escritorio-1280";
  try {
    const ctx = await contexto(navegador, ancho);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
    await page.waitForURL(/\/(hoy|inicio)$/, { timeout: 30_000 });
    await page.goto("/hoy");
    const hoja = page
      .getByRole("dialog")
      .filter({ has: page.locator("[data-aviso-prioritario]") })
      .last();
    await expect(hoja).toBeVisible();
    await foto(page, `${sfx}-aviso`);
    await esperarHidratacion(hoja.getByRole("button", { name: "Enterado" }));
    await hoja.getByRole("button", { name: "Enterado" }).click();
    await expect(hoja).toBeHidden();
    await foto(page, `${sfx}-franja`);
    await page.locator("[data-ver-prioritarios]").click();
    await expect(page.locator("[data-pendientes-de-hoy]")).toBeVisible();
    await foto(page, `${sfx}-cola`);
    await page.goto(`/censo?paciente=${estancia}`);
    await expect(page.locator("[data-prioritarios-ficha]").first()).toBeVisible();
    await foto(page, `${sfx}-ficha`);
    await page.goto("/censo");
    await page.waitForLoadState("load");
    await foto(page, `${sfx}-censo`);
    await page.goto("/hoy/entrega");
    await expect(page.locator("[data-entrega-prioritarios]")).toBeVisible();
    await foto(page, `${sfx}-entrega`);
    await ctx.close();

    const cj = await contexto(navegador, ancho);
    const jefe = await cj.newPage();
    jefe.setDefaultTimeout(20_000);
    await jefe.goto("/entrar");
    await jefe.getByLabel("Correo").fill(j.correo);
    await jefe.getByLabel("Contraseña").fill(j.contrasena);
    await jefe.getByRole("button", { name: "Entrar" }).click();
    await jefe.waitForURL(/\/jefatura$/);
    const tarjeta = jefe.locator("[data-prioritarios-tablero]");
    await expect(tarjeta).toBeVisible();
    await expect(jefe.locator("[data-mis-prioritarios]")).toBeVisible();
    await foto(jefe, `${sfx}-tablero-jefe`);
    await jefe.goto(`/censo?paciente=${estancia}`);
    await expect(jefe.locator("[data-prioritarios-ficha]:visible").first()).toBeVisible();
    void paciente;
    await foto(jefe, `${sfx}-ficha-jefe`);
    await cj.close();
  } finally {
    await navegador.close();
  }
}

for (const ancho of [1280, 390]) {
  test(`capturas a ${ancho} px`, async () => {
    const { j, paciente, estancia } = await escenario();
    await capturas(ancho, j, paciente, estancia);
  });
}
