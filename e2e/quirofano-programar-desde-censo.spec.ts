import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { cerrarGuardado, elegirSistema } from "./apoyo/material";
import { elegirOperacion, filaDeCola } from "./apoyo/mi-servicio";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  sinFestivosDeFabrica,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * «Programar» desde el censo y material al programar (QD; Ángel, 16-dic): el jefe toca «Programar»
 * en la pantalla del censo y el tablero de Quirófano abre con el paciente ya tomado («Toca un turno
 * para …»); en su ficha pide el material con el panel (sistema y vale) y programa. Un «Falta elegir el
 * material» (Piso contestó «Sí» y no hay vale) se destraba desde su renglón con «Elegir material», y el
 * pendiente de Piso pasa a «Material solicitado». Datos ficticios; no depende del día ni de la hora.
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
  sinFestivosDeFabrica(unidadId, servicioId);
  psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                  fija_servicio_hospital_id, ofrece_huecos)
        select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
          from public.servicios_hospital h
         where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null`);
  // Sala fija → sala propia (chips de un solo servicio), como la conversión de 1200.
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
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

/** Toca el primer espacio donde cabe (los destinos se iluminan con el paciente tomado). */
async function tocarLibre(page: Page) {
  const destino = page.locator('[data-ms-libre][data-ms-destino="ok"]').first();
  await expect(destino).toBeVisible();
  await destino.click();
}

/** 1138: el paciente aún no tiene el código de su operación: se pide en el mismo paso. */
async function ponerCodigo(page: Page) {
  const hoja = page.locator("[data-ms-hoja='codigo']");
  await elegirOperacion(hoja);
  await page.locator("[data-ms-guardar-codigo]").click();
  await expect(hoja).toHaveCount(0);
}

const estado = (id: string) => psql(`select estado from public.estancias where id = '${uuid(id)}'`);
const material = (id: string) =>
  psql(`select coalesce(string_agg(nombre || '|' || estado || '|' || (cirugia_id is not null), ','), '')
          from public.solicitudes_material where estancia_id = '${uuid(id)}' and anulada_en is null`);

const lugar = (id: string) =>
  psql(`select p.fecha || ' ' || p.sala_id || ' ' || p.inicio
          from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
         where c.estancia_id = '${uuid(id)}' and p.liberada_en is null`);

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
  const banda = page.locator("[data-ms-banda='tomada']");
  await expect(banda).toContainText(e.a, { timeout: 30_000 });
  await expect.poll(() => page.url()).not.toContain("programar=");
  await tocarLibre(page);
  await ponerCodigo(page);
  await expect.poll(() => estado(e.pa)).toBe("programado");
  // El material se pide desde su ficha.
  await page.locator("[data-ms-chip]").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Elegir material" }).click();
  await elegirSistema(page, "DHS", "Guardar material");
  await cerrarGuardado(page);
  await expect.poll(() => material(e.pa)).toBe("DHS|solicitado|true");
  await page.keyboard.press("Escape");

  // 3. Detenido por material: llega desde la dirección, se abre «Por programar» y dice por qué.
  await page.goto(`/quirofano?programar=${e.pb}`);
  const fila = filaDeCola(page, e.pb);
  await expect(fila).toContainText("Falta elegir el material", { timeout: 30_000 });
  const renglon = page.locator(".ms-qi-caja").filter({ has: fila });
  await renglon.locator("[data-ms-pedir-material]").click();
  await elegirSistema(page, "DCS", "Guardar material");
  await cerrarGuardado(page);
  await expect
    .poll(() =>
      psql(`select estado || '|' || coalesce(cierre_nota, '') from public.pendientes
             where estancia_id = '${uuid(e.pb)}' and tipo = 'material_osteosintesis'`),
    )
    .toMatch(/^resuelto\|Material solicitado · vale M-\d{6}$/);
  await expect(fila).not.toContainText("Falta elegir el material");
  await fila.click();
  await expect(banda).toContainText(e.b);
  await tocarLibre(page);
  await ponerCodigo(page);
  await expect.poll(() => estado(e.pb)).toBe("programado");
  expect(material(e.pb)).toBe("DCS|solicitado|true");

  // 4. Mover la recién programada (con «Mover» de su ficha) y «Deshacer»: regresa a donde estaba.
  const antes = lugar(e.pb);
  await page.locator("[data-ms-chip]").last().click();
  await page.locator("[data-ms-mover]").click();
  await tocarLibre(page);
  await expect(banda).toHaveCount(0);
  await expect.poll(() => lugar(e.pa) + lugar(e.pb)).not.toContain("null");
  await page.locator("[data-ms-deshacer]").click();
  await expect.poll(() => lugar(e.pb)).toBe(antes);
});
