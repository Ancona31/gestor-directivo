import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Q5A · Pedido de material con el panel único (1053–1055). El jefe ve en «Detenidos» al paciente de
 * Piso que requiere material sin pedir, lo pide desde su detalle (tocar, buscar el sistema, tocarlo y
 * «Pedir material»), el paciente sale de «Detenidos» y la base resuelve sola el proveedor de cada
 * clave (nadie lo elige). El jefe ve de quién es cada parte y confirma a mano lo que no tiene
 * proveedor; el médico de base ve el mismo pedido sin proveedor. Contra el Supabase local, con
 * datos y contratos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};

interface Escenario {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
  empresa: string;
}

/** Quirófano estrenado con su sala, un paciente de Piso listo pero con material sin pedir y un
 * contrato ficticio que trae la placa del sistema «Diáfisis de radio» (sus tornillos, no). */
async function sembrar(): Promise<Escenario> {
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
  const sufijo = randomUUID().slice(0, 6);
  const s = { servicioId, unidadId, residente: j.residente, medicos, sufijo };
  const paciente = `Paciente Prueba Material ${sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre: paciente,
    cama: "302",
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(s, estanciaId);
  // El pendiente «Material de osteosíntesis» abierto: «Detenidos · Falta pedir el material».
  psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_por)
        select '${unidadId}', '${servicioId}', '${uuid(estanciaId)}', 'material_osteosintesis', 'manual', p.id
          from public.personal p where p.servicio_id = '${servicioId}' and p.tipo = 'residente' limit 1;
        select app.recalcular_estado('${uuid(estanciaId)}');`);
  // Contrato ficticio a nombre de la jefatura (como lo captura en Material).
  const empresa = `Ortomédica Ficticia ${sufijo}`;
  const cuenta = uuid(
    psql(
      `select auth_user_id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe'`,
    ),
  );
  psql(`begin;
        select set_config('request.jwt.claim.sub', '${cuenta}', true),
               set_config('request.jwt.claims', '{"session_id": "${randomUUID()}"}', true);
        select app.fn_agregar_contrato_material(null, '{"nombre": "${empresa}"}',
          jsonb_build_object('numero', 'LP-PRUEBA-E2E-${sufijo}', 'anio', extract(year from current_date)::int,
                             'vigente_desde', current_date - 30, 'vigente_hasta', current_date + 300),
          '[{"nombre": "Grupo de prueba", "claves": ["060.725.1642"]}]');
        commit;`);
  return { j, estanciaId, paciente, empresa };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

test.use({ viewport: { width: 1280, height: 860 } });

test("el jefe pide el material de un detenido en pocos toques y confirma a mano lo sin proveedor", async ({
  page,
}) => {
  const e = await sembrar();
  await entrarJefe(page, e.j);
  await page.goto("/quirofano");
  const fila = page.locator(`[data-fila-cola="${e.estanciaId}"]`);
  await expect(fila).toBeVisible({ timeout: 20_000 });
  await expect(fila).toHaveAttribute("data-detenido", "");

  let toques = 0;
  await fila.click();
  toques++;
  await page.locator("[data-detalle] [data-pedir-material]").click();
  toques++;
  const hoja = page.locator("[data-hoja-material]");
  await expect(hoja.locator("[data-elegir-sistema]")).toBeVisible();
  await hoja.locator("[data-elegir-sistema] input[type=search]").fill("diáfisis de radio");
  await hoja.locator('[data-sistema="Diáfisis de radio"]').click();
  toques++;
  await expect(hoja.locator("[data-editor-opcion='1']")).toContainText("Diáfisis de radio");
  // Detalle al tocar: la pieza abre «¿Cuántas vas a ocupar?» y su complemento con sugerencias.
  await hoja.locator('[data-renglon="060.725.1642"] .qx-k').click();
  await expect(hoja.locator("[data-detalle-pieza]")).toContainText("¿Cuántas vas a ocupar?");
  expect(await colisiones(page)).toEqual([]);
  await page.locator("[data-guardar-material]").click();
  toques++;
  await expect(page.getByText("Material solicitado")).toBeVisible();
  expect(toques).toBeLessThanOrEqual(4);

  // La base: una solicitud con su opción; el proveedor salió de la clave (nadie lo eligió).
  expect(
    psql(`select m.estado || '|' || o.nombre || '|' || string_agg(k.clave || ':' || coalesce(e.nombre, '-'), ',' order by k.clave)
            from public.solicitudes_material m
            join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null
            join public.solicitud_material_claves k on k.opcion_id = o.id
            left join public.empresas_proveedoras e on e.id = k.empresa_id
           where m.estancia_id = '${uuid(e.estanciaId)}' and m.anulada_en is null
           group by m.estado, o.nombre`),
  ).toMatch(new RegExp(`^solicitado\\|Diáfisis de radio\\|060\\.725\\.1642:${e.empresa}(,|$)`));
  // Ya no está detenido por material; el pendiente de Piso se cumplió como con el vale.
  await expect(fila).not.toHaveAttribute("data-detenido", "", { timeout: 15_000 });
  expect(
    psql(`select estado || '|' || cierre_nota from public.pendientes
           where estancia_id = '${uuid(e.estanciaId)}' and tipo = 'material_osteosintesis'`),
  ).toBe("resuelto|Material solicitado");

  // El jefe ve de quién es cada parte y confirma a mano (los tornillos no los trae nadie).
  await fila.click();
  await page.locator("[data-detalle] [data-ver-material]").click();
  const vista = page.locator("[data-vista-pedido]");
  await expect(vista.locator("[data-estado-pedido]")).toHaveText("Solicitado");
  await expect(vista.locator("[data-proveedores]")).toContainText(e.empresa);
  await expect(vista.locator("[data-proveedores]")).toContainText("sin proveedor");
  await vista.locator('[data-confirmar-opcion="1"]').click();
  await expect(vista.locator("[data-estado-pedido]")).toHaveText("Confirmado");
  expect(
    psql(`select estado || '|' || confirmada_via from public.solicitudes_material
           where estancia_id = '${uuid(e.estanciaId)}' and anulada_en is null`),
  ).toBe("confirmado|jefe");
  await page.keyboard.press("Escape");

  // El médico de base ve el mismo pedido, sin proveedor ni botones de jefatura.
  await page.context().clearCookies();
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/quirofano");
  await page.locator(`[data-fila-cola="${e.estanciaId}"]`).click();
  await page.locator("[data-detalle] [data-ver-material]").click();
  const suya = page.locator("[data-vista-pedido]");
  await expect(suya.locator("[data-estado-pedido]")).toHaveText("Confirmado");
  await expect(suya.locator("[data-proveedores]")).toHaveCount(0);
  await expect(suya).not.toContainText(e.empresa);
});
