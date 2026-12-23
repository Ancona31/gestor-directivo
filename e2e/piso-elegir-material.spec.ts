import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  entrarComoResidente,
  estanciaDe,
  estudioDeImagen,
  irAlCensoTrasIngresar,
  materialSiLoPide,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
} from "./apoyo/censo";
import { imprimirFormato } from "./apoyo/impresion";
import {
  elegirYGuardar,
  guardarMaterial,
  panelDeMaterial,
  terminarSinImprimir,
} from "./apoyo/material-piso";
import { esperarHidratacion } from "./apoyo/reposo";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * El material se elige desde Piso (Ángel, 23 dic): «dentro de ese pendiente, ahí se tiene que abrir
 * directamente la petición de material de osteosíntesis para elegirlo». Guardarlo cierra el pendiente;
 * imprimir es opcional; en la tarjeta queda a la mano para cambiarlo. Los vales viejos se reimprimen.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};

async function ingresarPorDatos(s: ServicioCenso, nombre: string) {
  const d = await dispositivoDe(s.servicioId, s.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura transtrocantérica de fémur",
    p_lado: "derecho",
    p_requiere_protocolo: true,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { d, estanciaId: uuid((data as { estancia_id: string }).estancia_id) };
}

async function ficha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  const f = tarjetaPaciente(page, nombre);
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const pendientes = (estanciaId: string) =>
  psql(`select coalesce(string_agg(estado::text, ',' order by creado_en), '-') from public.pendientes
         where estancia_id = '${uuid(estanciaId)}' and tipo = 'material_osteosintesis'`);
/** «cuántos pedidos vivos|impreso|observaciones». */
const pedido = (estanciaId: string) =>
  psql(`select count(*) || '|' || coalesce(bool_or(x.impreso_en is not null), false) || '|' || coalesce(max(x.observaciones), '')
          from public.solicitud_material_pedidos x
          join public.solicitudes_material m on m.id = x.solicitud_id
         where m.estancia_id = '${uuid(estanciaId)}' and x.anulado_en is null`);

test("ingreso con «Sí» → pendiente → panel → guardar sin imprimir → tarjeta → cambiar", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  const nombre = "Paciente Prueba Material";
  const embudo = page.getByRole("dialog");
  const actual = embudo.locator("[data-paso]:not([data-saliente])");
  const opcion = (n: string | RegExp) => actual.getByRole("button", { name: n }).first();
  await page.goto("/censo/ingresar?via=urgencias");
  await embudo.getByLabel("NSS").fill(nss);
  await opcion("Continuar").click();
  await embudo.getByLabel("Agregado").fill("1M1980OR");
  await opcion("Continuar").click();
  await page.getByLabel("Nombre completo").fill(nombre);
  await opcion("Continuar").click();
  await opcion(/Fractura de la epífisis inferior del radio/).click();
  await embudo.getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
  await opcion("Continuar").click();
  await opcion(/Izquierdo/).click();
  await estudioDeImagen(page);
  await expect(actual.locator("[data-pregunta]")).toHaveText("¿En qué cama queda?");
  await embudo.getByRole("button", { name: /Ir al resumen/ }).click();
  await materialSiLoPide(page, "si");
  await expect(actual.locator("[data-pregunta]")).toHaveText("Revisa y confirma");
  await opcion("Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);

  const estanciaId = uuid((await estanciaDe(nss, s.unidadId))!.estancias![0].id);
  expect(pendientes(estanciaId)).toBe("abierto");
  const f = tarjetaPaciente(page, nombre);
  await expect(f).toBeVisible({ timeout: 20_000 });
  const renglon = f.getByRole("button", { name: /^Elegir: Elegir material de osteosíntesis/ });
  await esperarHidratacion(renglon);
  await renglon.click();
  // Directo el panel: ni hoja de imprimir ni «Ya la entregué sin imprimir».
  await expect(panelDeMaterial(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Ya la entregué sin imprimir" })).toHaveCount(0);
  const buscar = panelDeMaterial(page).getByLabel("Buscar sistema");
  await expect(async () => {
    await buscar.fill("DHS");
    await panelDeMaterial(page).locator('[data-sistema="DHS"]').first().click({ timeout: 3_000 });
    await expect(panelDeMaterial(page).locator("[data-editor-opcion]")).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 30_000 });
  await guardarMaterial(page);
  // Guardar cierra el pendiente y la ficha se vuelve a leer, con lo de imprimir todavía a la vista.
  await expect.poll(() => pendientes(estanciaId), { timeout: 15_000 }).toBe("resuelto");
  await expect(renglon).toHaveCount(0, { timeout: 20_000 });
  await terminarSinImprimir(page);
  expect(pedido(estanciaId)).toBe("1|false|");
  expect(
    psql(`select app.material_solicitado_de(e) ->> 'solicitado' from public.estancias e
                where e.id = '${estanciaId}'`),
  ).toBe("true");

  // La tarjeta dice el material; se cambia desde ahí y sigue siendo un solo pedido, sin pendientes.
  const bloque = await abrirBloque(f, "material");
  await expect(bloque.locator('[data-tarjeta-material="solicitado"]')).toContainText("DHS", {
    timeout: 20_000,
  });
  await bloque.getByRole("button", { name: "Cambiar el pedido" }).click();
  const panel = panelDeMaterial(page);
  await expect(panel.locator("[data-editor-opcion]")).toBeVisible({ timeout: 20_000 });
  await panel.getByLabel("Observaciones").fill("Traer completo el set de colocación");
  await guardarMaterial(page);
  await terminarSinImprimir(page);
  await expect
    .poll(() => pedido(estanciaId), { timeout: 15_000 })
    .toBe("1|false|Traer completo el set de colocación");
  expect(pendientes(estanciaId)).toBe("resuelto");
});

test("con fecha y sin material, el residente lo elige desde el pendiente", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const nombre = "Paciente Prueba Confecha";
  const { d, estanciaId } = await ingresarPorDatos(s, nombre);
  const { error } = await d
    .schema("app")
    .rpc("fn_contestar_material", { p_estancia: estanciaId, p_requiere: true });
  expect(error).toBeNull();
  psql(`select app.quirofano_sembrar('${uuid(s.unidadId)}', '${uuid(s.servicioId)}')`);
  psql(`with e as (select * from public.estancias where id = '${estanciaId}'),
             sala as (insert into public.salas (unidad_id, servicio_id, nombre)
                      select unidad_id, servicio_id, 'Sala 1' from e returning id),
             c as (insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                                diagnostico_texto, procedimiento_planeado_texto, requiere_material)
                   select unidad_id, servicio_id, paciente_id, id, 'piso', 'programada', 'Fractura de prueba',
                          'Osteosíntesis', true from e returning id)
        insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
                                                     turno, inicio, fin, cirugia_id, estado)
        select e.unidad_id, e.servicio_id, h.id, sala.id, current_date + 5, 'matutino', now() + interval '5 days',
               now() + interval '5 days 1 hour', c.id, 'programada'
          from e, sala, c, public.servicios_hospital h
         where h.unidad_id = e.unidad_id and h.servicio_argus_id = e.servicio_id and h.quitado_en is null`);
  await entrarComoResidente(page, s);
  const f = await ficha(page, estanciaId, nombre);
  const renglon = f.getByRole("button", { name: /^Elegir: Elegir material de osteosíntesis/ });
  await esperarHidratacion(renglon);
  await renglon.click();
  await elegirYGuardar(page, "DHS");
  await expect.poll(() => pendientes(estanciaId), { timeout: 15_000 }).toBe("resuelto");
  expect(pedido(estanciaId)).toBe("1|false|");
  // Ya guardado y con fecha, solo la jefatura lo cambia: la tarjeta dice por qué.
  const bloque = await abrirBloque(f, "material");
  await expect(bloque).toContainText("Ya tiene fecha: el material solo lo cambia la jefatura.", {
    timeout: 20_000,
  });
  await expect(bloque.getByRole("button", { name: "Cambiar el pedido" })).toHaveCount(0);
});

test("un vale viejo se reimprime; uno nuevo ya no se llena: «Formatos» abre el panel", async ({
  page,
}) => {
  // En escritorio la hoja se cierra sola al abrirse el diálogo de impresión. En el teléfono sin hoja de
  // compartir (como el Chromium de las pruebas) abre el PDF en otra pestaña y se queda, a propósito.
  await page.setViewportSize({ width: 1280, height: 860 });
  const s = await sembrarCensoIngreso();
  const nombre = "Paciente Prueba Valeviejo";
  const { d, estanciaId } = await ingresarPorDatos(s, nombre);
  const { error } = await d.schema("app").rpc("fn_emitir_formato", {
    p_estancia: estanciaId,
    p_formato: "material",
    p_contenido: { material: [{ descripcion: "Placa DCP 4.5" }], alternativo: [] },
    p_pendiente: null,
    p_clave: randomUUID(),
    p_marcar_solicitud: false,
  } as never);
  if (error) throw new Error(`vale viejo: ${error.message}`);
  await entrarComoResidente(page, s);
  const f = await ficha(page, estanciaId, nombre);
  const formatos = (await abrirBloque(f, "acciones")).getByRole("button", { name: /^Formatos/ });
  await esperarHidratacion(formatos);
  await formatos.click();
  const lista = page.getByRole("dialog", { name: "Formatos" });
  await lista.getByRole("button", { name: /^Vale de material · folio 000001/ }).click();
  const hoja = page.getByRole("dialog", { name: /Reimprimir Vale de material/i });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  const pdf = await imprimirFormato(page, hoja);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(
    psql(`select count(*) from public.formatos_emitidos
                where estancia_id = '${estanciaId}' and reimpresion_de is not null`),
  ).toBe("1");

  await expect(async () => {
    await formatos.click({ timeout: 3_000 });
    await expect(lista).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await lista.getByRole("button", { name: /^Elegir material de osteosíntesis/ }).click();
  await expect(panelDeMaterial(page)).toBeVisible({ timeout: 20_000 });
});

test("«Material no disponible» → elegir → «Confirmar que llegó»: la espera solo se quita con «Ya llegó»", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const nombre = "Paciente Prueba Detenido";
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "107", protocolo: true });
  await completarProtocolo(s, estanciaId);
  const espera = () =>
    psql(`select coalesce(string_agg(motivo || ' ' || creado_en, ','), '-') from public.programar_detenciones
           where estancia_id = '${uuid(estanciaId)}' and terminada_en is null`);
  const programar = page.locator("[data-estado-programar]");
  await entrarComoResidente(page, s);

  // 1. Detener: sigue en Listos y nace el de elegir.
  await page.goto(`/censo/${estanciaId}/programar`);
  const detener = page.getByRole("button", { name: "Algo lo detiene" });
  await esperarHidratacion(detener);
  await detener.click();
  await page
    .getByRole("dialog")
    .locator("[data-paso]:not([data-saliente])")
    .getByRole("button", { name: /^Material no disponible/ })
    .click();
  await expect.poll(espera, { timeout: 15_000 }).toMatch(/^material /);
  const desde = espera();
  expect(pendientes(estanciaId)).toBe("abierto");

  // 2. Elegirlo no quita la espera: enseguida toca confirmar que llegó, con los mismos días.
  let f = await ficha(page, estanciaId, nombre);
  const elegir = f.getByRole("button", { name: /^Elegir: Elegir material de osteosíntesis/ });
  await esperarHidratacion(elegir);
  await elegir.click();
  await elegirYGuardar(page, "DHS");
  await expect(elegir).toHaveCount(0, { timeout: 20_000 });
  const confirmar = f.getByRole("button", { name: /Confirmar que llegó el material/ }).first();
  await expect(confirmar).toBeVisible({ timeout: 20_000 });
  expect(espera()).toBe(desde);
  await page.goto(`/censo/${estanciaId}/programar`);
  await expect(programar).toContainText(/Espera material · (hoy|1 d)/, { timeout: 20_000 });

  // 3. «Ya llegó»: se cierra, deja de esperar y el pedido no cambia.
  const antes = pedido(estanciaId);
  f = await ficha(page, estanciaId, nombre);
  await esperarHidratacion(confirmar);
  await confirmar.click();
  await page
    .getByRole("dialog", { name: "Confirmar que llegó el material" })
    .getByRole("button", { name: "Ya llegó el material", exact: true })
    .click();
  await expect.poll(espera, { timeout: 15_000 }).toBe("-");
  expect(pendientes(estanciaId)).toBe("resuelto,resuelto");
  expect(pedido(estanciaId)).toBe(antes);
  await page.goto(`/censo/${estanciaId}/programar`);
  await expect(programar).toHaveAttribute("data-estado-programar", "listo", { timeout: 20_000 });
  await expect(programar).not.toContainText("Espera material");
});
