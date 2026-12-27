import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  marcarOperado,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// r1 (0640, fallas de fondo del 6 dic):
//  · «Completar protocolo» decía «no le falta nada» con la VPA cerrada sin resultado. Un solo juez
//    (la base): la página dice el motivo con su número y su acceso directo. Lo anormal (plaquetas
//    bajas) avisa con su número y su umbral y no bloquea la programación.
//  · Anular según el origen real: el jefe anula la Hb escrita a mano, también pasado el plazo; lo
//    nacido por regla, «No aplica» con motivo de cualquier residente.
//  · La hoja «Asignar» del jefe: «Cerrar» (antes «Cancelar», que parecía quitar el pendiente) y
//    «No aplica o anular…» a la vista.
//  · «Tipo» se abre con la primera letra sin mover la lista bajo el dedo.
// No depende de la hora del día. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

interface Paciente {
  estanciaId: string;
  nombre: string;
}

const abiertoDe = (estanciaId: string, tipo: string) =>
  psql(`select coalesce((select id::text from public.pendientes where estancia_id = '${estanciaId}'
          and tipo = '${tipo}' and estado = 'abierto' order by nacio_en limit 1), '')`);

/**
 * Con protocolo (joven: VPA, labs, ECG, tele y Rx de la lesión), todo capturado por el residente
 * con los valores dados y la VPA apta, salvo que `vpa` sea false.
 */
async function conProtocolo(
  j: Jefatura,
  nombre: string,
  {
    hb = 13,
    plaquetas = 250000,
    vpa = true,
  }: { hb?: number; plaquetas?: number; vpa?: boolean } = {},
): Promise<Paciente> {
  const s = Math.random().toString(16).slice(2, 6);
  const completo = `${nombre} ${s}`;
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: completo,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M2000OR",
    p_diagnostico_cie10: "S82.2",
    p_diagnostico_texto: "Fractura de tibia de prueba",
    p_lado: "derecho",
    p_cama: `R-${s.slice(0, 3)}`,
    p_requiere_protocolo: true,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const labs = await d.schema("app").rpc("fn_capturar_laboratorios", {
    p_estancia: estanciaId,
    p_hb: hb,
    p_tp_seg: 12,
    p_plaquetas: plaquetas,
    p_tomado_en: new Date(Date.now() - 3_600_000).toISOString(),
    p_contexto: "prequirurgico",
    p_clave_idempotencia: randomUUID(),
  } as never);
  if (labs.error) throw new Error(`labs: ${labs.error.message}`);
  for (const t of ["ecg", "rx_torax", "rx_lesion"]) {
    const id = abiertoDe(estanciaId, t);
    if (!id) continue;
    const r = await d
      .schema("app")
      .rpc("fn_resolver_pendiente", { p_pendiente: id, p_nota: "Ya está" } as never);
    if (r.error) throw new Error(`${t}: ${r.error.message}`);
  }
  if (vpa) {
    const v = await d.schema("app").rpc("fn_capturar_valoracion", {
      p_estancia: estanciaId,
      p_tipo: "vpa",
      p_resultado: "apto",
      p_clave_idempotencia: randomUUID(),
    } as never);
    if (v.error) throw new Error(`vpa: ${v.error.message}`);
  }
  return { estanciaId, nombre: completo };
}

async function contexto(
  browser: Browser,
  viewport: { width: number; height: number } = { width: 1280, height: 860 },
): Promise<BrowserContext> {
  const telefono = viewport.width < 900;
  return browser.newContext({
    viewport,
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrarResidente(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
  return page;
}

async function entrarJefe(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

async function ficha(page: Page, p: Paciente) {
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  const f = page.getByRole("dialog", { name: p.nombre, exact: true });
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const cierre = (id: string) =>
  psql(`select estado || ' · ' || coalesce(cierre_decision::text, '') || ' · ' ||
               coalesce(cierre_nota, '') || ' · ' || coalesce(cerrado_por::text, '')
          from public.pendientes where id = '${id}'`);

// ── A. Un solo juez del protocolo ───────────────────────────────────────────────
// Ángel, 6 dic: «está bien que avise que los labs están alterados pero eso no debe bloquear la
// programación»; «deberá de ser solo aviso». Plaquetas bajas: protocolo completo, listo, con aviso.
test("/protocolo con plaquetas bajas: «Protocolo completo» con el aviso, su número y su umbral; sí se programa", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba Plaquetas", { plaquetas: 132000 });
  // La base lo deja listo: el aviso no bloquea.
  expect(psql(`select estado from public.estancias where id = '${p.estanciaId}'`)).toBe(
    "listo_para_programar",
  );
  const ctx = await contexto(browser);
  const page = await entrarResidente(ctx, j);
  await page.goto(`/censo/${p.estanciaId}/protocolo`);
  await expect(page.getByRole("heading", { name: "Protocolo completo" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/con analíticas anormales/)).toBeVisible();
  const aviso = page.getByRole("link", { name: /Plaquetas 132 mil, menor de 150 mil/ });
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText("Capturar laboratorios");
  // En el paso de programar, el mismo aviso con su número.
  await page.goto(`/censo/${p.estanciaId}/programar`);
  await expect(page.locator("[data-estado-programar=listo]")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[data-avisos-protocolo]")).toContainText(
    "Plaquetas 132 mil, menor de 150 mil",
  );
  // Y en la ficha, bajo «Programar cirugía».
  await ficha(page, p);
  await expect(page.getByText(/Con avisos: Plaquetas 132 mil, menor de 150 mil/)).toBeVisible();
  await ctx.close();
});

test("/protocolo con la VPA cerrada sin resultado: la pide (sin pendiente nuevo), nunca «completo»", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba Vpa Cerrada", { vpa: false });
  // Como quedaron algunos en staging antes de 0640: la VPA cancelada sin capturarla.
  const vpa = abiertoDe(p.estanciaId, "vpa");
  expect(vpa).not.toBe("");
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
               cierre_nota = 'Cerrada sin capturar'
         where id = '${vpa}'`);
  const ctx = await contexto(browser);
  const page = await entrarResidente(ctx, j);
  await page.goto(`/censo/${p.estanciaId}/protocolo`);
  await expect(page.getByText("Valoración preanestésica (VPA)").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Protocolo completo")).toHaveCount(0);
  await expect(page.getByText(/no le falta nada/)).toHaveCount(0);
  // 0643 (r2): la VPA cerrada no renace como pendiente nuevo (antes duplicaba la VPA en la ficha y
  // le daba trabajo nuevo al modo pendientes). Falta igual y se captura aquí, sin pendiente.
  psql(`select app.vpa_faltante_del_protocolo(e.servicio_id) from public.estancias e
         where e.id = '${p.estanciaId}'`);
  expect(
    psql(`select count(*) from public.pendientes
           where estancia_id = '${p.estanciaId}' and tipo = 'vpa' and estado = 'abierto'`),
  ).toBe("0");
  expect(psql(`select estado from public.estancias where id = '${p.estanciaId}'`)).toBe(
    "recien_ingresado",
  );
  await ctx.close();
});

// ── B. Anular y «No aplica» según el origen ────────────────────────────────────
test("el jefe anula una Hb escrita a mano pasado el plazo, desde la hoja «Asignar» («Cerrar», no «Cancelar»)", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const s = Math.random().toString(16).slice(2, 6);
  const nombre = `Paciente Prueba Hb Escrita ${s}`;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura de fémur de prueba",
    p_cama: `H-${s.slice(0, 3)}`,
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const p = { estanciaId: (data as { estancia_id: string }).estancia_id, nombre };
  marcarOperado(p.estanciaId);
  const residente = await idDe(j.servicioId, j.residente);
  // Escrita por el residente ayer (su plazo de 10 minutos ya pasó).
  const hb =
    psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion,
                                                  origen, datos, creado_en, actualizado_en, creado_por)
                   select e.unidad_id, e.servicio_id, e.id, 'hb_posquirurgica', 'Hb de las 6 h', 'manual',
                          '{"escrito": true}', now() - interval '1 day', now() - interval '1 day', '${residente}'
                     from public.estancias e where e.id = '${p.estanciaId}'
                   returning id`);
  const ctx = await contexto(browser);
  const page = await entrarJefe(ctx, j);
  const f = await ficha(page, p);
  // El botón «Asignar» del jefe abre su hoja: «Cerrar» y, a la vista, «No aplica o anular…».
  const renglon = f.locator(`[data-asignar-pendiente="${hb}"]`);
  await esperarHidratacion(renglon);
  await renglon.click();
  const asignar = page
    .getByRole("dialog")
    .filter({ has: page.locator("[data-hoja-asignar]") })
    .last();
  await expect(asignar).toBeVisible();
  await expect(asignar.getByRole("button", { name: "Cancelar", exact: true })).toHaveCount(0);
  // El botón de texto (además de la ✕ de la hoja, que también se llama «Cerrar»).
  await expect(asignar.getByText("Cerrar", { exact: true })).toBeVisible();
  await asignar.getByRole("button", { name: "No aplica o anular…" }).click();
  await expect(asignar).toBeHidden();
  const quitar = page
    .getByRole("dialog")
    .filter({ has: page.locator("[data-anular-pendiente]") })
    .last();
  await expect(quitar.getByRole("button", { name: "No aplica", exact: true })).toBeVisible();
  await quitar.getByRole("button", { name: "Anular pendiente", exact: true }).click();
  const motivo = page.getByRole("dialog", { name: "¿Por qué se anula?" });
  await motivo.getByRole("button", { name: "Paciente equivocado", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Pendiente anulado" })).toBeVisible();
  const jefe = await idDe(j.servicioId, j.jefe);
  await expect
    .poll(() => cierre(hb), { timeout: 15_000 })
    .toBe(`cancelado · anulado · Paciente equivocado · ${jefe}`);
  await ctx.close();
});

test("un residente marca «No aplica» con motivo en un pendiente nacido por regla (ECG del protocolo)", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba No Aplica");
  // Vuelve a pedir el ECG por la regla (como al iniciar el protocolo): no lo escribió nadie.
  const ecg =
    psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen,
                                                   regla_clave, creado_en, actualizado_en)
                    select e.unidad_id, e.servicio_id, e.id, 'ecg', 'regla', 'protocolo',
                           now() - interval '2 hours', now() - interval '2 hours'
                      from public.estancias e where e.id = '${p.estanciaId}'
                    returning id`);
  const ctx = await contexto(browser, { width: 390, height: 844 });
  const page = await entrarResidente(ctx, j);
  const f = await ficha(page, p);
  const opciones = f.locator(`[data-opciones-pendiente="${ecg}"]`);
  await esperarHidratacion(opciones);
  await opciones.tap();
  const hoja = page
    .getByRole("dialog")
    .filter({ has: page.locator("[data-no-aplica-pendiente]") })
    .last();
  // Nació por regla: no se anula, «No aplica».
  await expect(hoja.getByRole("button", { name: /^Anular pendiente/ })).toHaveCount(0);
  await hoja.getByRole("button", { name: "No aplica", exact: true }).tap();
  const motivo = page.getByRole("dialog", { name: "¿Por qué no aplica?" });
  await motivo.getByRole("button", { name: "Ya se hizo antes", exact: true }).tap();
  await expect(page.getByRole("status").filter({ hasText: "No aplica" })).toBeVisible();
  const residente = await idDe(j.servicioId, j.residente);
  await expect
    .poll(() => cierre(ecg), { timeout: 15_000 })
    .toBe(`cancelado · no_aplica · Ya se hizo antes · ${residente}`);
  await ctx.close();
});

// ── C. «Tipo» se abre con la primera letra sin mover la lista bajo el dedo ──────
test("390 «Agregar pendiente»: al abrirse «Tipo» con la primera letra, la lista no se mueve y el toque cae donde se ve", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba Tipo");
  const ctx = await contexto(browser, { width: 390, height: 844 });
  const page = await entrarResidente(ctx, j);
  const f = await ficha(page, p);
  const agregar = f.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(agregar);
  await agregar.tap();
  const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(modal).toBeVisible();
  await modal.getByLabel("Pendiente", { exact: true }).pressSequentially("C");
  const lista = modal.getByRole("radiogroup", { name: "Tipo del pendiente" });
  await expect(lista).toBeVisible();
  const curacion = lista.locator('[data-categoria="curacion"]');
  // La lista entra con «aparecer» (6 px, 280 ms); después nada la recorre bajo el dedo. (La
  // hipótesis del corrimiento con el teclado en pantalla no se reproduce aquí: sin teclado virtual
  // en el navegador de pruebas. Ver el reporte r1.)
  await page.waitForTimeout(400);
  const antes = await curacion.boundingBox();
  await page.waitForTimeout(700);
  const despues = await curacion.boundingBox();
  expect(antes && despues && Math.abs(antes.y - despues.y)).toBeLessThan(1);
  // Sin operar: la Hb posquirúrgica se ve apagada, con su porqué.
  await expect(lista.locator('[data-categoria="hb_posquirurgica"]')).toContainText(
    "No está operado",
  );
  // El toque en las coordenadas que se veían cae en «Curación».
  await page.touchscreen.tap(despues!.x + despues!.width / 2, despues!.y + despues!.height / 2);
  await expect(modal.locator('[data-tipo-elegido="curacion"]')).toBeVisible();
  await ctx.close();
});
