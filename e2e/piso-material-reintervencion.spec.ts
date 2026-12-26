import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { elegirYGuardar, panelDeMaterial } from "./apoyo/material-piso";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  dispositivoDe,
  haySupabase,
  horaLocalDelServicio,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * A un operado no se le pide material (1318, Ángel 25-dic). Y si la cirugía ya empezó y se agrega material
 * para la reintervención, con la nota todavía abierta, es un pedido nuevo: el de la primera no cambia.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

type Servicio = Awaited<ReturnType<typeof sembrarCensoIngreso>>;
const PRIMERA = "Material a medida";
const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString();
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};

/** Mediodía en la unidad: la cirugía de hace unas horas siempre es de hoy. */
async function servicio() {
  const s = await sembrarCensoIngreso();
  horaLocalDelServicio(s.servicioId, 12);
  return s;
}

/** Una función de la app, desde el celular de un médico (el del residente es el del navegador). */
async function comoMedico(s: Servicio, funcion: string, datos: Record<string, unknown>) {
  const d = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  const { data, error } = await d.schema("app").rpc(funcion as never, datos as never);
  if (error) throw new Error(`${funcion}: ${error.message}`);
  return data as unknown;
}

/**
 * Internado con una cirugía que ya empezó y sigue sin nota; con o sin su material elegido: en la urgencia,
 * ya en quirófano (lo de siempre); en la programada, antes de empezar.
 */
async function enQuirofano(
  s: Servicio,
  nombre: string,
  {
    origen = "urgencia",
    material = true,
  }: { origen?: "urgencia" | "piso"; material?: boolean } = {},
) {
  const { estanciaId } = await pacienteEn(s, { nombre, ingresoHaceHoras: 5 });
  const estancia = uuid(estanciaId);
  let cirugia: string;
  if (origen === "urgencia") {
    cirugia = (await comoMedico(s, "fn_solicitar_urgencia", {
      p_paciente: { estancia_id: estancia },
      p_datos: {
        entrada_en: hace(3),
        diagnostico_cie10: "S52.5",
        diagnostico_texto: "Fractura de radio distal",
        procedimiento_cie9: "79.32",
        procedimiento_texto: "Osteosíntesis de radio",
        motivo: "fractura_expuesta",
        cirujano_id: s.medicos[0].id,
      },
      p_clave: randomUUID(),
    })) as string;
  } else {
    psql(`select app.quirofano_sembrar('${uuid(s.unidadId)}', '${uuid(s.servicioId)}')`);
    cirugia = psql(`
      with e as (select * from public.estancias where id = '${estancia}'),
           sala as (insert into public.salas (unidad_id, servicio_id, nombre)
                    select unidad_id, servicio_id, 'Sala 1' from e returning id),
           c as (insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                              diagnostico_texto, procedimiento_planeado_texto, requiere_material,
                                              cirujano_id)
                 select unidad_id, servicio_id, paciente_id, id, 'piso', 'programada', 'Fractura de prueba',
                        'Osteosíntesis', ${material}, '${uuid(s.medicos[0].id)}' from e returning id),
           p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
                                                              fecha, turno, inicio, fin, cirugia_id, estado)
                 select e.unidad_id, e.servicio_id, h.id, sala.id, app.hoy_de_la_unidad(e.unidad_id), 'matutino',
                        now() + interval '1 hour', now() + interval '3 hours', c.id, 'programada'
                   from e, sala, c, public.servicios_hospital h
                  where h.unidad_id = e.unidad_id and h.servicio_argus_id = e.servicio_id and h.quitado_en is null
                 returning id)
      select c.id from c, p`);
  }
  uuid(cirugia);
  if (material)
    await comoMedico(s, "fn_pedir_material", {
      p_cirugia: cirugia,
      p_estancia: null,
      p_opciones: [{ renglones: [{ tipo: "pieza", clave: "060.725.1642" }] }],
      p_clave: randomUUID(),
    });
  if (origen === "piso")
    psql(`update public.programaciones_quirofano set inicio = now(), fin = now() + interval '2 hours'
           where cirugia_id = '${cirugia}'`);
  return { estancia, cirugia };
}

/** Cierra la nota: salió de quirófano hace una hora. */
const cerrarNota = (s: Servicio, cirugia: string) =>
  comoMedico(s, "fn_cerrar_cirugia", {
    p_cirugia: cirugia,
    p_datos: {
      fue_la_planeada: true,
      complicaciones: false,
      sangrado_ml: 50,
      entrada: hace(3),
      salida: hace(1),
      mayor: true,
      herida: "limpia",
      sale: "en_evolucion",
      razon: "se_agravo",
      cirujano_id: s.medicos[0].id,
    },
    p_clave: randomUUID(),
  });

async function ficha(page: Page, estancia: string, nombre: string) {
  await page.goto(`/censo?paciente=${estancia}`);
  const f = tarjetaPaciente(page, nombre);
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

/** Todo lo del pedido vivo de una cirugía: si algo cambia, cambia esto. */
const pedidoDeCirugia = (cirugia: string) =>
  psql(`select coalesce(string_agg(m::text || p::text, '|'), '-') from public.solicitudes_material m
          join public.solicitud_material_pedidos p on p.solicitud_id = m.id and p.anulado_en is null
         where m.cirugia_id = '${cirugia}' and m.anulada_en is null`);

for (const [cual, origen] of [
  ["urgencia", "urgencia"],
  ["programada de hoy", "piso"],
] as const)
  test(`reintervención con la nota abierta (${cual}): pedido nuevo, y el de la primera no cambia`, async ({
    page,
  }) => {
    const s = await servicio();
    const nombre = "Paciente Prueba Reintervenido";
    const { estancia, cirugia } = await enQuirofano(s, nombre, { origen });
    const antes = pedidoDeCirugia(cirugia);
    expect(antes).not.toBe("-");
    await entrarComoResidente(page, s);
    let f = await ficha(page, estancia, nombre);
    let bloque = await abrirBloque(f, "material");
    await expect(bloque.locator("[data-tarjeta-material]")).toContainText(PRIMERA, {
      timeout: 20_000,
    });

    // Se agrega el de la reintervención.
    const agregar = f.getByRole("button", { name: "Agregar pendiente", exact: true });
    await esperarHidratacion(agregar);
    await agregar.click();
    const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
    await agregarPendiente(modal, { texto: "Placa para la reintervención", tipo: "material" });
    await expect(modal).toBeHidden();
    const renglon = f.getByRole("button", { name: /^Elegir: Placa para la reintervención/ });
    await expect(renglon).toBeVisible({ timeout: 20_000 });

    // (a) El panel abre vacío, no con el pedido de la cirugía que se está haciendo.
    await renglon.click();
    const panel = panelDeMaterial(page);
    await expect(panel).toContainText("Se había pedido escrito: «Placa para la reintervención»", {
      timeout: 20_000,
    });
    await expect(panel.locator("[data-editor-opcion]")).toHaveCount(0);

    // (b) Guardar crea otro pedido y cumple el pendiente; el de la primera cirugía sigue igual.
    await elegirYGuardar(page, "DHS");
    await expect(renglon).toHaveCount(0, { timeout: 20_000 });
    expect(pedidoDeCirugia(cirugia)).toBe(antes);
    expect(
      psql(`select p.estado || '|' || (m.cirugia_id is null) from public.pendientes p
              join public.solicitudes_material m on m.pendiente_id = p.id and m.anulada_en is null
             where p.estancia_id = '${estancia}' and p.descripcion = 'Placa para la reintervención'`),
    ).toBe("resuelto|true");

    // (c) La ficha enseña el nuevo.
    const enseniaElNuevo = async () => {
      bloque = await abrirBloque(f, "material");
      const tarjeta = bloque.locator('[data-tarjeta-material="solicitado"]');
      await expect(tarjeta).toContainText("DHS", { timeout: 20_000 });
      await expect(tarjeta).not.toContainText(PRIMERA);
      await expect(bloque.getByRole("button", { name: "Cambiar el pedido" })).toBeVisible();
    };
    await enseniaElNuevo();

    // (d) Con la nota cerrada, también, y se puede cambiar.
    await cerrarNota(s, cirugia);
    f = await ficha(page, estancia, nombre);
    await enseniaElNuevo();
    expect(
      psql(`select count(*) from public.solicitudes_material
             where estancia_id = '${estancia}' and anulada_en is null`),
    ).toBe("2");
  });

test("ya operado: su material en solo lectura; si no requería, sin sección", async ({ page }) => {
  const s = await servicio();
  const con = "Paciente Prueba Conmaterial";
  const sin = "Paciente Prueba Sinmaterial";
  const a = await enQuirofano(s, con);
  const b = await enQuirofano(s, sin, { material: false });
  await cerrarNota(s, a.cirugia);
  await cerrarNota(s, b.cirugia);
  await entrarComoResidente(page, s);

  let f = await ficha(page, a.estancia, con);
  const bloque = await abrirBloque(f, "material");
  await expect(bloque.locator("[data-tarjeta-material]")).toContainText(PRIMERA, {
    timeout: 20_000,
  });
  for (const boton of ["Elegir material", "Cambiar el pedido", "No requiere"])
    await expect(bloque.getByRole("button", { name: boton })).toHaveCount(0);

  f = await ficha(page, b.estancia, sin);
  await abrirBloque(f, "acciones"); // la ficha ya está completa
  await expect(f.locator('[data-seccion-ficha="material"]')).toHaveCount(0);
});
