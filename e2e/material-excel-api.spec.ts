import { expect, test } from "@playwright/test";
import { sembrarContratoDhs } from "./apoyo/material";
import { clienteJefe, sembrarMiServicio, uuid } from "./apoyo/mi-servicio-bloques";
import { psql } from "./apoyo/supabase";

/**
 * El Excel de un contrato por la API de Supabase, como lo manda la app: cotejar, aplicar y deshacer. La API rechaza los
 * update sin where, y las pruebas SQL no se enteran porque se conectan directo (1388). Datos ficticios.
 */
test("Excel del contrato: cotejar, aplicar y deshacer pasan por la API", async () => {
  const e = await sembrarMiServicio();
  const jefe = (await clienteJefe(e.j)).schema("app");
  await sembrarContratoDhs(e, await clienteJefe(e.j));
  const contrato = uuid(
    psql(`select id from public.contratos_material where servicio_id = '${uuid(e.servicioId)}'`),
  );
  const [clave, descripcion] = psql(
    `select n.clave || '|' || n.descripcion_completa from public.contrato_claves k
       join public.claves_material_nacional n on n.clave = k.clave
      where k.contrato_id = '${contrato}' order by k.clave limit 1`,
  ).split(/\|(.*)/);
  const renglones = [
    { fila: 8, clave_excel: clave, clave, grupo: "Cadera", descripcion, precio: 180 },
  ];
  const precio = () =>
    psql(`select coalesce(precio_unitario::float::text, '-') from public.contrato_claves
           where contrato_id = '${contrato}' and clave = '${clave}' and activo`);
  const antes = precio();

  const cotejo = await jefe.rpc("cotejo_excel_material", {
    p_contrato: contrato,
    p_renglones: renglones,
    p_decisiones: {},
  } as never);
  expect(cotejo.error).toBeNull();
  expect(cotejo.data).toEqual(expect.arrayContaining([expect.objectContaining({ clave })]));

  const aplicado = await jefe.rpc("fn_aplicar_excel_material", {
    p_contrato: contrato,
    p_version: Number(
      psql(`select version from public.contratos_material where id = '${contrato}'`),
    ),
    p_idempotencia: crypto.randomUUID(),
    p_archivo: {
      nombre: "prueba.xlsx",
      hoja: "Hoja",
      fila_encabezado: 7,
      acomodo: { clave: ["B"], precio: "D" },
    },
    p_renglones: renglones,
    p_decisiones: {},
  } as never);
  expect(aplicado.error).toBeNull();
  expect(precio()).toBe("180");

  const [carga, version] = psql(
    `select id || '|' || version from public.importaciones_contrato where contrato_id = '${contrato}'`,
  ).split("|");
  const deshecho = await jefe.rpc("fn_deshacer_excel_material", {
    p_importacion: carga,
    p_version: Number(version),
  } as never);
  expect(deshecho.error).toBeNull();
  expect(precio()).toBe(antes);
});
