import { expect, test, type Browser } from "@playwright/test";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import { sembrarContratoDhs } from "./apoyo/material";
import { clienteJefe, sembrarMiServicio, uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import {
  ampliarDispositivos,
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
} from "./apoyo/supabase";

/**
 * Se cancela una cirugía con material ya confirmado: su proveedor deja de verla y le queda un aviso
 * discreto; otra empresa no se entera; al deshacer, el aviso se quita y todo vuelve igual. Aquí se hace lo
 * de Quirófano alrededor de las dos piezas de Material, en su orden. Datos ficticios. La regla de la base se
 * prueba en supabase/tests/1413. Con CAPTURAS_CANCELADA=<carpeta> guarda las pantallas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

const CAPTURAS = process.env.CAPTURAS_CANCELADA;

/** Una persona de esa empresa, ya dentro en su teléfono. */
async function entrar(browser: Browser, e: Escenario, nombre: string, empresa: string) {
  const persona = uuid(
    psql(`insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
          values ('${e.unidadId}', '${e.servicioId}', 'proveedor', '${nombre}') returning id`),
  );
  psql(`insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre, referencia_externa)
        select '${persona}', unidad_id, servicio_id, nombre, id from public.empresas_proveedoras
         where id = '${uuid(empresa)}'`);
  darPin(persona, PIN_DE_PRUEBA);
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await contexto.newPage();
  await abrirHospital(page, sembrarHospital(e.servicioId));
  await elegirNombre(page, nombre);
  await escribirPin(page, PIN_DE_PRUEBA);
  await expect(page.getByRole("heading", { name: /^Listo/ })).toBeVisible({ timeout: 20_000 });
  return page;
}

test("cirugía cancelada: aviso discreto solo a su proveedor, y al deshacer se quita", async ({
  browser,
}) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  const jefe = await clienteJefe(e.j);
  const empresa = await sembrarContratoDhs(e, jefe);
  const anio = new Date().getFullYear();
  const otro = await jefe.schema("app").rpc("fn_agregar_contrato_material", {
    p_empresa: null,
    p_proveedor: { nombre: "Implantes Ejemplo del Sur" },
    p_contrato: {
      numero: "LP-PRUEBA-2",
      anio,
      vigente_desde: `${anio - 1}-01-01`,
      vigente_hasta: `${anio + 1}-12-31`,
    },
    p_grupos: [{ nombre: "Otras", claves: ["060.211.1718"] }],
  } as never);
  expect(otro.error).toBeNull();
  const otraEmpresa = (otro.data as unknown as { empresa_id: string }[])[0].empresa_id;
  const pedido = await jefe.schema("app").rpc("fn_pedir_material", {
    p_cirugia: e.cx.ana,
    p_estancia: null,
    p_opciones: [
      {
        sistema_id: psql(`select id from public.sistemas_material
                           where servicio_id = '${e.servicioId}' and nombre = 'DHS'`),
        renglones: [{ tipo: "pieza", clave: "060.725.6609", cantidad: 1 }],
      },
    ],
  } as never);
  expect(pedido.error).toBeNull();
  const solicitud = uuid((pedido.data as unknown as { solicitud_id: string }).solicitud_id);
  const cirugia = uuid(e.cx.ana);

  const suya = await entrar(browser, e, "Pedro Pech Uno", empresa);
  const ajena = await entrar(browser, e, "Teresa Tun Dos", otraEmpresa);
  const canceladas = suya.getByRole("list", { name: "Cirugías canceladas" });

  await suya.goto(`/proveedor?solicitud=${solicitud}`);
  await suya.getByRole("button", { name: "Tengo todo" }).click();
  await suya.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(suya.getByText("Listo. La jefatura ya lo ve.")).toBeVisible({ timeout: 20_000 });
  await expect(canceladas).toHaveCount(0);
  const paciente = psql(`select p.nombre_completo from public.cirugias c
                           join public.pacientes p on p.id = c.paciente_id where c.id = '${cirugia}'`);

  // Los dos momentos, cada uno en una sola transacción y con la sesión de la jefatura.
  const conSesion = (cuerpo: string) =>
    psql(`do $$ begin
      perform set_config('request.jwt.claim.sub', (select x.auth_user_id::text from public.personal x
        where x.servicio_id = '${e.servicioId}' and x.tipo = 'jefe' and x.auth_user_id is not null limit 1), true);
      perform set_config('request.jwt.claims', '{"session_id": "${crypto.randomUUID()}"}', true);
      set constraints all deferred;
      ${cuerpo}
    end $$`);
  conSesion(`
    if app.material_al_quitar_cirugia('${cirugia}') is distinct from '${solicitud}' then raise 'no apartó'; end if;
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida'
     where cirugia_id = '${cirugia}' and liberada_en is null;
    update public.cirugias set estado = 'suspendida', programacion_actual_id = null where id = '${cirugia}';`);

  await suya.goto("/proveedor");
  await expect(canceladas.getByRole("listitem")).toHaveCount(1);
  await expect(canceladas).toContainText(paciente);
  await expect(canceladas).toContainText(/Se canceló la cirugía del \w+ \d+ de \w+/);
  await expect(canceladas).not.toContainText(/egres|motivo|suspendi/i);
  await expect(suya.getByRole("button", { name: new RegExp(paciente) })).toHaveCount(0);
  await expect(suya.getByRole("dialog")).toHaveCount(0);
  for (const [ancho, alto] of [
    [390, 844],
    [1280, 800],
  ]) {
    await suya.setViewportSize({ width: ancho, height: alto });
    await expect(canceladas).toBeVisible();
    expect(
      await suya.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    for (const tema of ["light", "dark"] as const) {
      await suya.emulateMedia({ colorScheme: tema });
      if (CAPTURAS) await suya.screenshot({ path: `${CAPTURAS}/cancelada-${ancho}-${tema}.png` });
    }
  }
  await suya.setViewportSize({ width: 390, height: 844 });

  await ajena.goto("/proveedor");
  await expect(ajena.getByText("Sin cirugías con tu material")).toBeVisible();
  await expect(ajena.getByRole("list", { name: "Cirugías canceladas" })).toHaveCount(0);
  await expect(ajena.getByText(paciente)).toHaveCount(0);

  conSesion(`
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id,
                                                 fecha, turno, inicio, fin, estado)
    select unidad_id, servicio_id, servicio_hospital_id, cirugia_id, sala_id, fecha, turno, inicio, fin, 'programada'
      from public.programaciones_quirofano where cirugia_id = '${cirugia}' order by liberada_en desc limit 1;
    update public.cirugias set estado = 'programada', programacion_actual_id = (select id from public.programaciones_quirofano
      where cirugia_id = '${cirugia}' and liberada_en is null) where id = '${cirugia}';
    if app.material_al_regresar_cirugia('${cirugia}') is distinct from 'igual' then raise 'no volvió igual'; end if;`);

  // Sin recargar a mano: al volver a la app se pone al día sola.
  await suya.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(canceladas).toHaveCount(0, { timeout: 20_000 });
  await suya.goto(`/proveedor?solicitud=${solicitud}`);
  await expect(suya.getByRole("checkbox").first()).toBeChecked();
  expect(
    psql(`select string_agg(distinct estado::text, ',') from public.solicitud_material_claves
           where solicitud_id = '${solicitud}'`),
  ).toBe("confirmada");
  if (CAPTURAS) await suya.screenshot({ path: `${CAPTURAS}/deshecha-390.png` });
});
