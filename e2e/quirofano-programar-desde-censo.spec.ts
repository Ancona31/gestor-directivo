import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { elegirOperacionEnLaHoja } from "./apoyo/mi-servicio";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * «Programar» desde el censo y material al programar (QD; Ángel, 16-dic): el jefe toca «Programar»
 * en la pantalla del censo y el tablero de Quirófano abre con el paciente ya tomado («Toca un turno
 * para …»); en la hoja pide el material con un toque («Sí requiere» y qué material) y programa. Un
 * «Detenido · Falta pedir el material» (Piso contestó «Sí» y no hay vale) se destraba desde su
 * detalle con «Pedir material» y se programa. Datos ficticios; no depende del día ni de la hora.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};

async function sembrar() {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                  fija_servicio_hospital_id, ofrece_huecos)
        select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
          from public.servicios_hospital h
         where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null`);
  const medicos = await Promise.all(
    j.medicos.map(async (nombre) => ({ id: await idDe(servicioId, nombre), nombre })),
  );
  const s = {
    servicioId,
    unidadId,
    residente: j.residente,
    medicos,
    sufijo: randomUUID().slice(0, 6),
  };
  const a = `Paciente Prueba Censo ${s.sufijo}`;
  const b = `Paciente Prueba Detenido ${s.sufijo}`;
  const pa = (
    await pacienteEn(s, { nombre: a, cama: "311", protocolo: true, ingresoHaceHoras: 30 })
  ).estanciaId;
  const pb = (
    await pacienteEn(s, { nombre: b, cama: "312", protocolo: true, ingresoHaceHoras: 30 })
  ).estanciaId;
  await completarProtocolo(s, pa);
  await completarProtocolo(s, pb);
  // A: «Listo · con recomendaciones» (VPO apta con recomendaciones), como la captura del jefe.
  const residente = await dispositivoDe(servicioId, j.residente);
  const { error } = await residente.schema("app").rpc("fn_capturar_valoracion", {
    p_estancia: pa,
    p_tipo: "vpo",
    p_resultado: "apto_con_recomendaciones",
    p_nota: "Suspender IECAs 24 h antes.",
  } as never);
  if (error) throw new Error(`valoración con recomendaciones: ${error.message}`);
  // B: Piso contestó «¿Requiere material? Sí» y nadie entregó el vale (detenido por material).
  const residenteId = uuid(await idDe(servicioId, j.residente));
  psql(`update public.estancias set requiere_material = true, requiere_material_en = now(),
               requiere_material_por = '${residenteId}' where id = '${uuid(pb)}';
        insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_por)
        values ('${unidadId}', '${servicioId}', '${uuid(pb)}', 'material_osteosintesis', 'Placa', 'manual',
                '${residenteId}');
        select app.recalcular_estado('${uuid(pb)}');`);
  for (const id of [pa, pb])
    expect(psql(`select estado from public.estancias where id = '${uuid(id)}'`)).toBe(
      "listo_para_programar",
    );
  return { j, a, b, pa, pb };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** Toca el primer turno libre del tablero (los destinos se iluminan al tener tomado al paciente). */
async function tocarTurnoLibre(page: Page) {
  const destino = page.locator('[data-celda][data-destino="ok"]').first();
  await expect(destino).toBeVisible();
  await destino.click();
}

async function programarEnLaHoja(page: Page, material?: string) {
  const hoja = page.getByRole("dialog", { name: "Programar" });
  await expect(hoja).toBeVisible();
  // 1138: el paciente aún no tiene el código de su operación: la hoja lo pide primero.
  await elegirOperacionEnLaHoja(hoja);
  await hoja
    .getByRole("group", { name: "Tiempo de sala" })
    .getByRole("button", { name: "2 h", exact: true })
    .click();
  if (material !== undefined) {
    const fila = hoja.locator("[data-material-programar]");
    await expect(fila).toContainText("Sin contestar");
    await fila.getByRole("button", { name: "Sí requiere" }).click();
    await hoja.getByLabel("¿Qué material?").fill(material);
  }
  await hoja.getByRole("button", { name: "Programar", exact: true }).click();
  await expect(hoja).toBeHidden();
}

const estado = (id: string) => psql(`select estado from public.estancias where id = '${uuid(id)}'`);
const material = (id: string) =>
  psql(`select coalesce(string_agg(nombre || '|' || estado || '|' || (cirugia_id is not null), ','), '')
          from public.solicitudes_material where estancia_id = '${uuid(id)}' and anulada_en is null`);

const lugar = (id: string) =>
  psql(`select p.fecha || ' ' || p.sala_id || ' ' || p.inicio
          from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
         where c.estancia_id = '${uuid(id)}' and p.liberada_en is null`);

/** Arrastra con el ratón (como quirofano-programar). */
async function arrastrar(page: Page, desde: Locator, hasta: Locator) {
  await desde.scrollIntoViewIfNeeded();
  const a = (await desde.boundingBox())!;
  const x0 = a.x + a.width / 2;
  const y0 = a.y + Math.min(a.height / 2, 30);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 12, y0 + 8, { steps: 3 });
  await hasta.scrollIntoViewIfNeeded().catch(() => {});
  const b = (await hasta.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + Math.min(b.height / 2, 30), { steps: 12 });
  await page.mouse.up();
}

test("jefe con su cuenta, listo con recomendaciones: desde el censo «Programar» abre el tablero con el paciente tomado; material al programar, detenido por material y mover con «Deshacer»", async ({
  page,
}) => {
  const e = await sembrar();
  await entrarJefe(page, e.j);

  // 1. El censo: listo, botón principal «Programar» (y «Algo lo detiene» como secundario).
  await page.goto(`/censo/${e.pa}/programar`);
  await expect(page.locator("[data-estado-programar]")).toHaveAttribute(
    "data-estado-programar",
    "listo",
    { timeout: 20_000 },
  );
  await expect(page.locator("[data-estado-programar]")).toContainText("con recomendaciones");
  // El jefe con su cuenta ve «Programar» (antes dependía del estado del quirófano y se escondía).
  await expect(page.getByRole("link", { name: "Programar", exact: true })).toBeVisible();
  await expect(page.getByText("La fecha la pone quien programa")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Algo lo detiene" })).toBeVisible();
  await page.getByRole("link", { name: "Programar", exact: true }).click();

  // 2. El tablero con el paciente tomado; la dirección ya no lo repite.
  await expect(page.getByText(`Toca un turno para ${e.a}`)).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.url()).not.toContain("programar=");
  await tocarTurnoLibre(page);
  await programarEnLaHoja(page, "DHS 135°");
  await expect.poll(() => estado(e.pa)).toBe("programado");
  expect(material(e.pa)).toBe("DHS 135°|solicitado|true");

  // 3. Detenido por material: llega desde la dirección, se abre «Por programar» y dice por qué.
  await page.goto(`/quirofano?programar=${e.pb}`);
  await expect(page.locator("[data-cajon]")).toHaveAttribute("data-abierto", "");
  await expect(page.getByText(/Falta pedir el material/).first()).toBeVisible();
  await page.waitForTimeout(450);
  await page.locator(`[data-fila-cola="${e.pb}"]`).click();
  await page.getByRole("button", { name: "Pedir material" }).click();
  await page.getByLabel("¿Qué material?").fill("Placa bloqueada 3.5");
  await page.getByRole("button", { name: "Pedir", exact: true }).click();
  await expect(page.getByText(`Toca un turno para ${e.b}`)).toBeVisible();
  await expect
    .poll(() =>
      psql(`select estado || '|' || coalesce(cierre_nota, '') from public.pendientes
             where estancia_id = '${uuid(e.pb)}' and tipo = 'material_osteosintesis'`),
    )
    .toBe("resuelto|Material solicitado");
  await tocarTurnoLibre(page);
  await programarEnLaHoja(page);
  await expect.poll(() => estado(e.pb)).toBe("programado");
  expect(material(e.pb)).toBe("Placa bloqueada 3.5|solicitado|true");

  // 4. Mover la recién programada y «Deshacer» enseguida: regresa a donde estaba.
  const antes = lugar(e.pb);
  const tarjeta = page.locator(".qx-cx[data-cirugia]", { hasText: e.b });
  const celdaAntes = await tarjeta.evaluate(
    (el) => el.closest("[data-celda]")?.getAttribute("data-celda") ?? "",
  );
  // El mismo día, otro turno (hoy solo se cambia la sala o la hora; otro día, cualquiera).
  const [dia, sala] = celdaAntes.split("|");
  const destino = page
    .locator(`[data-celda^="${dia}|${sala}|"]:not([data-celda="${celdaAntes}"])`)
    .filter({ hasNotText: e.a })
    .filter({ hasNotText: e.b })
    .first();
  expect(await destino.getAttribute("data-celda")).not.toBe(celdaAntes);
  await arrastrar(page, tarjeta, destino);
  await expect(page.getByRole("dialog", { name: "Programar" })).toHaveCount(0);
  await expect.poll(() => lugar(e.pb)).not.toBe(antes);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => lugar(e.pb)).toBe(antes);
});
