import { expect, test, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { nssFicticio } from "./apoyo/censo";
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

/**
 * Diagnóstico (5 dic, staging, Ángel): en /pendientes, residente «en computadora», tarjeta «Lo mío,
 * en curso · Recabar Hb posquirúrgica 1 de 1» de un paciente en espera de cama en urgencias;
 * «Capturar resultados [Enter]», captura todos los valores, «Guardar»… y la tarjeta se queda.
 *
 * Causa: la captura del piso (CapturarLabs) no manda contexto; la base deduce «posquirúrgico» solo
 * si hay una cirugía `realizada` de ESTA estancia con salida antes de la toma
 * (app.censo_contexto_de_toma, 0154) y solo entonces cierra `hb_posquirurgica`
 * (app.censo_capturar_fijos, 0154). Sin esa cirugía (operado de urgencia sin registro, o cirugía en
 * otra estancia) la batería se guarda como prequirúrgica, el aviso dice «Laboratorios guardados» y
 * el pendiente sigue abierto.
 *
 * Las tres pruebas documentan el comportamiento ACTUAL (la primera y la tercera fallarán cuando se
 * arregle: entonces se invierten a `toBe("resuelto")`). Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const ESCRITORIO = { width: 1280, height: 860 };
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

interface Caso {
  j: Jefatura;
  estanciaId: string;
  pendienteId: string;
  paciente: string;
}

/** Paciente (sin cama = espera en urgencias) con «Recabar Hb posquirúrgica» ya en segundo tiempo. */
async function caso(opciones: {
  cama?: string;
  cirugia?: boolean;
  /** Ingreso posquirúrgico con «cirugía de urgencia» (sin registro: solo el cirujano). */
  urgenciaSinRegistro?: boolean;
}): Promise<Caso> {
  const s = Math.random().toString(16).slice(2, 6);
  const paciente = `Paciente Prueba HbPq ${s}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const cirujano = opciones.urgenciaSinRegistro
    ? psql(`select id from public.personal where servicio_id = '${uuid(j.servicioId)}'
             and nombre_completo = '${j.medicos[0]}'`)
    : null;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: opciones.urgenciaSinRegistro ? "posquirurgico" : "urgencias",
    ...(cirujano ? { p_cirujano_id: cirujano } : {}),
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura de prueba",
    p_lado: "izquierdo",
    ...(opciones.cama ? { p_cama: opciones.cama } : {}),
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = uuid((data as { estancia_id: string }).estancia_id);
  if (opciones.cirugia) {
    // Cirugía realizada de esta estancia, con salida hace 3 h (lo que dejaría la programación).
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                       entrada_quirofano, salida_quirofano)
          select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
                 now() - interval '5 hours', now() - interval '3 hours'
            from public.estancias e where e.id = '${estanciaId}'`);
  }
  // Piso limpio: solo el pendiente bajo prueba.
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${estanciaId}' and estado = 'abierto'`);
  const p = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estanciaId,
    p_tipo: "hb_posquirurgica",
  } as never);
  if (p.error) throw new Error(`pendiente: ${p.error.message}`);
  const pendienteId = uuid((p.data as { id: string }).id);
  const sol = await d.schema("app").rpc("fn_pendiente_solicitar", {
    p_pendiente: pendienteId,
    p_clave: randomUUID(),
  } as never);
  if (sol.error) throw new Error(`solicitar: ${sol.error.message}`);
  return { j, estanciaId, pendienteId, paciente };
}

async function entrar(browser: Browser, c: Caso): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(c.j.servicioId, c.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}

const estado = (id: string) =>
  psql(
    `select estado || coalesce(' · ' || cierre_nota, '') from public.pendientes where id = '${id}'`,
  );
const contextoUltimaBateria = (e: string) =>
  psql(`select contexto from public.baterias_laboratorio where estancia_id = '${e}'
         order by creado_en desc limit 1`);

/** Escritorio: Empezar (Enter) → Capturar resultados (Enter) → todos los valores → Guardar. */
async function capturarDesdeElModo(page: Page) {
  await page.goto("/pendientes");
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
  const mesa = page.locator("[data-modo-escritorio]");
  await page.getByRole("radio", { name: "Escritorio" }).click();
  await expect(mesa.locator("[data-propuesta]")).toContainText("Recabar Hb posquirúrgica", {
    timeout: 20_000,
  });
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Enter");
  const mio = mesa.locator('[data-caja="mio"]');
  await expect(mio).toContainText(/Lo mío, en curso · Recabar Hb posquirúrgica 1 de 1/i, {
    timeout: 20_000,
  });
  await expect(mio.locator("[data-hacer]")).toContainText("Capturar resultados");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Enter");
  const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await expect(modal).toBeVisible();
  await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
  // «Capturó todos los valores»: los cinco habituales.
  for (const [k, v] of [
    ["hb", "11.2"],
    ["tp", "12.5"],
    ["plaquetas", "250"],
    ["glucosa", "98"],
    ["tsh", "2.1"],
  ] as const) {
    const campo = modal.locator(`input[data-bateria-campo="${k}"]`);
    if (await campo.count()) await campo.fill(v);
  }
  await modal.getByRole("button", { name: "Guardar" }).click();
  await expect(modal).toBeHidden({ timeout: 30_000 });
  await expect(page.getByText("Laboratorios guardados")).toBeVisible();
  // Lo que ve Ángel unos segundos después (el sondeo es cada 8 s).
  await page.waitForTimeout(10_000);
  return mio;
}

test("DEFECTO: en urgencias sin cama y sin cirugía registrada, la Hb posquirúrgica no se cierra", async ({
  browser,
}) => {
  const c = await caso({});
  const page = await entrar(browser, c);
  const mio = await capturarDesdeElModo(page);
  expect(contextoUltimaBateria(c.estanciaId)).toBe("prequirurgico");
  expect(estado(c.pendienteId)).toBe("abierto");
  await expect(mio).toContainText("Recabar Hb posquirúrgica");
});

test("con cama y cirugía realizada de la estancia, la misma captura sí la cierra", async ({
  browser,
}) => {
  const c = await caso({ cama: "305", cirugia: true });
  const page = await entrar(browser, c);
  const mio = await capturarDesdeElModo(page);
  expect(contextoUltimaBateria(c.estanciaId)).toBe("posquirurgico");
  expect(estado(c.pendienteId)).toBe("resuelto · Resultados capturados");
  await expect(mio).not.toContainText("Recabar Hb posquirúrgica");
});

test("DEFECTO, el caso de Ángel: posquirúrgico de urgencia sin registro, esperando cama en urgencias", async ({
  browser,
}) => {
  const c = await caso({ urgenciaSinRegistro: true });
  expect(
    psql(`select via_ingreso || ' · ' || coalesce(cama, 'sin cama') || ' · cirugías: ' ||
                 (select count(*) from public.cirugias x where x.estancia_id = e.id)
            from public.estancias e where e.id = '${c.estanciaId}'`),
  ).toBe("posquirurgico · sin cama · cirugías: 0");
  const page = await entrar(browser, c);
  const mio = await capturarDesdeElModo(page);
  expect(contextoUltimaBateria(c.estanciaId)).toBe("prequirurgico");
  expect(estado(c.pendienteId)).toBe("abierto");
  await expect(mio).toContainText("Recabar Hb posquirúrgica");
  // Ni recargando: el pendiente sigue abierto en la base.
  await page.reload();
  await expect(page.locator('[data-modo-escritorio] [data-caja="mio"]')).toContainText(
    "Recabar Hb posquirúrgica",
    { timeout: 20_000 },
  );
});

test("la cama no importa: con cama pero sin cirugía registrada tampoco se cierra", async ({
  browser,
}) => {
  const c = await caso({ cama: "306" });
  const page = await entrar(browser, c);
  await capturarDesdeElModo(page);
  expect(contextoUltimaBateria(c.estanciaId)).toBe("prequirurgico");
  expect(estado(c.pendienteId)).toBe("abierto");
});
