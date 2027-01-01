import { expect, type Page } from "@playwright/test";
import type { clienteJefe, Escenario } from "./mi-servicio-bloques";
import { uuid } from "./mi-servicio-bloques";
import { clienteAnonimo, psql } from "./supabase";

/** Material de osteosíntesis en las E2E: su contrato, su proveedor y pedir desde el panel. Ficticio. */
type Jefe = Awaited<ReturnType<typeof clienteJefe>>;

/**
 * Un contrato vigente de una empresa con las claves del DHS, menos el clavillo (queda sin contrato).
 * Empieza el año anterior: el 1 de enero empezaría hoy, y lo que se quita el día en que empieza no deja rastro.
 */
export async function sembrarContratoDhs(e: Pick<Escenario, "servicioId">, jefe: Jefe) {
  const claves = psql(`select string_agg(distinct r.clave, ',') from public.sistema_renglones r
                         join public.sistemas_material s on s.id = r.sistema_id
                        where s.servicio_id = '${e.servicioId}' and s.nombre = 'DHS' and r.clave <> '060.046.1263'`)
    .split(",")
    .concat(
      psql(`select string_agg(distinct k.clave, ',') from public.juego_claves k
              join public.sistema_renglones r on r.juego_id = k.juego_id
              join public.sistemas_material s on s.id = r.sistema_id
             where s.servicio_id = '${e.servicioId}' and s.nombre = 'DHS'`).split(","),
    );
  const anio = new Date().getFullYear();
  const { data, error } = await jefe.schema("app").rpc("fn_agregar_contrato_material", {
    p_empresa: null,
    p_proveedor: { nombre: "Ortopédica Ejemplo del Norte" },
    p_contrato: {
      numero: "LP-PRUEBA-1",
      anio,
      vigente_desde: `${anio - 1}-01-01`,
      vigente_hasta: `${anio + 1}-12-31`,
    },
    p_grupos: [{ nombre: "Cadera", claves }],
  } as never);
  expect(error).toBeNull();
  return uuid((data as unknown as { empresa_id: string }[])[0].empresa_id);
}

/** La sesión de una persona de esa empresa (como la deja Acceso: su fila, su liga y su equipo). */
export async function proveedorDe(e: Pick<Escenario, "servicioId" | "unidadId">, empresa: string) {
  const cliente = clienteAnonimo();
  const { data, error } = await cliente.auth.signInAnonymously();
  if (error || !data.user) throw new Error(`proveedor: ${error?.message}`);
  psql(`with p as (insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                   values ('${e.unidadId}', '${e.servicioId}', 'proveedor', 'Proveedor Ficticio Uno') returning id),
             m as (insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre, referencia_externa)
                   select id, '${e.unidadId}', '${e.servicioId}', 'Ortopédica Ejemplo del Norte', '${uuid(empresa)}' from p)
        insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, origen)
        select '${uuid(data.user.id)}', '${e.servicioId}', '${e.unidadId}', 'proveedor', p.id, true, 'codigo' from p`);
  return cliente;
}

interface Solicitud {
  solicitud_id: string;
  fecha: string;
  opciones: { renglones: { claves: { id: string }[] }[] }[];
}

/** El proveedor dice que tiene todo lo suyo de todas sus cirugías. Devuelve cuántas contestó. */
export async function tengoTodo(proveedor: Awaited<ReturnType<typeof proveedorDe>>) {
  const app = proveedor.schema("app");
  const { data, error } = await app.rpc("solicitudes_del_proveedor", {});
  expect(error).toBeNull();
  const lista = data as unknown as Solicitud[];
  for (const s of lista) {
    const r = await app.rpc("fn_responder_material", {
      p_solicitud: s.solicitud_id,
      p_fecha: s.fecha,
      p_tengo: s.opciones.flatMap((o) =>
        o.renglones.flatMap((x) => x.claves.map((k) => uuid(k.id))),
      ),
      p_no_tengo: [],
    } as never);
    expect(r.error).toBeNull();
  }
  return lista.length;
}

/** En el panel abierto: busca el sistema, lo toca y termina con el botón que se diga. */
export async function elegirSistema(page: Page, sistema: string, boton: RegExp | string) {
  const panel = page.locator("dialog[open]").filter({ has: page.locator("[data-panel-material]") });
  await panel.getByLabel("Buscar sistema").fill(sistema);
  await panel.locator(`[data-sistema="${sistema}"]`).first().click();
  await expect(panel.locator("[data-editor-opcion]")).toBeVisible();
  await panel.getByRole("button", { name: boton }).click();
  await expect(panel).toHaveCount(0);
}

/** «Material guardado»: ofrece imprimir, sin abrir nada solo, y se cierra con «Listo». */
export async function cerrarGuardado(page: Page) {
  const hoja = page.getByRole("dialog", { name: "Material guardado" });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(hoja.getByRole("button", { name: "Imprimir solicitud" })).toBeVisible();
  await expect(solicitudAbierta(page)).toHaveCount(0);
  await hoja.getByRole("button", { name: "Listo" }).click();
  await expect(hoja).toHaveCount(0);
}

/** La solicitud en papel, ya abierta. */
export const solicitudAbierta = (page: Page) =>
  page.getByRole("dialog", { name: "Solicitud de material" });
