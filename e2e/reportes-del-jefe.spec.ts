import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { entrarJefe, sembrarMiServicio } from "./apoyo/mi-servicio-bloques";
import { pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * Administrativo · Reportes: los cuatro a un toque, el mes de al lado y el Excel con lo mismo que la pantalla. Solo el jefe.
 * Datos ficticios. Con REPORTES_CAPTURAS=<carpeta> guarda cómo se ven.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ viewport: { width: 1280, height: 860 }, actionTimeout: 15_000 });
const T = { timeout: 30_000 };
const CAPTURAS = process.env.REPORTES_CAPTURAS;

const boton = (page: Page, nombre: RegExp) =>
  page.getByRole("group", { name: "Reporte" }).getByRole("button", { name: nombre });
const pedir = (page: Page, consulta: string) =>
  page.evaluate(async (q) => {
    const r = await fetch(`/api/reportes-del-jefe/excel?${q}`);
    return { estado: r.status, texto: r.ok ? "" : await r.text() };
  }, consulta);

test("el jefe ve los cuatro reportes, cambia de mes y baja el Excel; nadie más", async ({
  page,
  browser,
}) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const e = await sembrarMiServicio();
  // La operada y la suspendida, a mitad del mes pasado.
  psql(`set local session_replication_role = replica;
        update public.programaciones_quirofano p
           set fecha = d.dia, inicio = d.dia + time '15:00', fin = d.dia + time '16:00'
          from (select (date_trunc('month', app.hoy_de_la_unidad('${e.unidadId}')) - interval '15 days')::date dia) d
         where p.cirugia_id in ('${e.cx.operada}', '${e.cx.suspendida}');
        set local session_replication_role = origin;
        insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa,
          que_falta, registrada_por, via)
        select p.unidad_id, p.servicio_id, p.cirugia_id, p.id, 'suspendida', app.causa_grupo('falta_insumos'),
               'falta_insumos', 'Placa ficticia', '${e.jefePersonal}', 'mano'
          from public.programaciones_quirofano p where p.cirugia_id = '${e.cx.suspendida}';
        set local session_replication_role = replica;
        update public.cirugia_suspensiones set cuenta_en_estadistica = true where cirugia_id = '${e.cx.suspendida}'`);
  const medicos = await Promise.all(
    e.j.medicos.map(async (nombre) => ({ id: await idDe(e.servicioId, nombre), nombre })),
  );
  await pacienteEn(
    {
      servicioId: e.servicioId,
      unidadId: e.unidadId,
      residente: e.j.residente,
      medicos,
      sufijo: "r",
    },
    { nombre: "Jacaranda Luna Sol", cama: "12", protocolo: true, ingresoHaceHoras: 20 * 24 },
  );

  await entrarJefe(page, e.j);
  await page.goto("/administrativo/reportes");
  await expect(boton(page, /^Estancia prolongada 1$/)).toHaveAttribute("aria-pressed", "true", T);
  const tabla = page.getByRole("table", { name: "Estancia prolongada" });
  await expect(tabla.getByRole("row", { name: /Jacaranda Luna Sol/ })).toContainText("20");

  await boton(page, /^En espera de cirugía/).click();
  const espera = page.getByRole("table", { name: "En espera de cirugía" });
  await expect(espera.getByRole("columnheader", { name: "Días naturales" })).toBeVisible();
  // Del que lleva más al que lleva menos; quien ya tiene fecha no sale.
  await expect(espera.getByRole("row").nth(1)).toContainText("Jacaranda Luna Sol");
  await expect(espera.getByRole("row", { name: /Teodoro Balam Ek/ })).toContainText(
    "Piso, cama 306",
  );
  await expect(espera.getByRole("row", { name: /María de los Ángeles/ })).toContainText(
    "Consulta externa",
  );
  await expect(espera.getByText("Ana Sofía Pech Tzuc")).toHaveCount(0);

  await boton(page, /^Suspendidas 0$/).click();
  await expect(page.getByText(/^Sin suspendidas en /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Mes siguiente" })).toBeDisabled();
  await page.getByRole("button", { name: "Mes anterior" }).click();
  await expect(boton(page, /^Suspendidas 1$/)).toBeVisible(T);
  const suspendidas = page.getByRole("table", { name: "Suspendidas" });
  await expect(suspendidas).toContainText("Jacinto Ek Tun");
  await expect(suspendidas).toContainText("Placa ficticia");
  await expect(page.getByText(/^Primera causa: .+, 1 de 1$/)).toBeVisible();

  // Al recargar, el mismo reporte y el mismo mes.
  await boton(page, /^Procedimientos del mes 1$/).click();
  await page.reload();
  await expect(page.getByRole("table", { name: "Procedimientos del mes" })).toContainText(
    "Ismael Couoh Pech",
    T,
  );

  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Bajar en Excel" }).click(),
  ]);
  expect(descarga.suggestedFilename()).toMatch(/^procedimientos-\d{4}-\d{2}\.xlsx$/);
  const libro = readFileSync(await descarga.path());
  expect(libro.subarray(0, 2).toString()).toBe("PK");
  expect(libro.toString("utf8")).toContain("Ismael Couoh Pech");
  // Queda quién lo bajó; el archivo no se guarda.
  expect(
    psql(`select count(*) from auditoria.lecturas where servicio_id = '${e.servicioId}'
            and accion = 'exportar' and objeto_tipo = 'reporte_del_jefe_procedimientos'`).trim(),
  ).toBe("1");
  expect((await pedir(page, "reporte=otro")).estado).toBe(404);

  // Sin conexión lo dice y no baja nada.
  await page.route("**/api/reportes-del-jefe/**", (r) => r.abort());
  await page.getByRole("button", { name: "Bajar en Excel" }).click();
  await expect(page.getByText("No hubo conexión. Vuelve a intentarlo.")).toBeVisible();
  await page.unroute("**/api/reportes-del-jefe/**");

  for (const [nombre, width, height] of [
    ["computadora", 1280, 860],
    ["telefono", 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const r of ["Estancia", "En espera", "Procedimientos", "Suspendidas"]) {
      await boton(page, new RegExp(`^${r}`)).click();
      const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(ancho, `${nombre} ${r}: no se recorre de lado`).toBeLessThanOrEqual(width);
      if (CAPTURAS)
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme });
          await page.waitForTimeout(700);
          await page.screenshot({ path: `${CAPTURAS}/${nombre}-${r}-${colorScheme}.png` });
        }
    }
  }
  const lista = page.getByRole("list", { name: "Suspendidas" });
  await expect(lista.getByText("Jacinto Ek Tun")).toBeVisible();

  // El residente no los ve ni los baja.
  const otro = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const res = await otro.newPage();
  await res.goto("/entrar");
  expect((await pedir(res, "reporte=espera")).estado).toBe(401);
  await res.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
  await expect(res).toHaveURL(/\/(hoy|inicio)$/, T);
  expect((await pedir(res, "reporte=espera")).estado).toBe(403);
  await res.goto("/administrativo/reportes");
  await expect(res.getByRole("group", { name: "Reporte" })).toHaveCount(0);
  await expect(res).not.toHaveURL(/reportes/, T);
  await otro.close();
});
