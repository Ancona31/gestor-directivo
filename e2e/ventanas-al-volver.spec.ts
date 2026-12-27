import { expect, test, type Locator, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { panelDeMaterial } from "./apoyo/material-piso";
import { chip, entrarJefe, fecha, sembrarMiServicio, uuid } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Una ventana abierta sobre otra sigue encima al salir de la pantalla y volver con «atrás»: Next la conserva y, al
 * volver, reabre las ventanas en el orden en que están escritas, no en el que se abrieron. En las que usan la pieza
 * común de ventanas de Quirófano, Piso y Acceso. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 30_000 };

/** Sale a otra pantalla dentro de la app y regresa con «atrás». */
async function salirYVolver(page: Page, a: string) {
  const antes = new URL(page.url()).pathname;
  await page.evaluate(
    (x) =>
      (window as unknown as { next: { router: { push(r: string): void } } }).next.router.push(x),
    a,
  );
  await expect.poll(() => new URL(page.url()).pathname, T).toBe(a);
  await expect(page.locator("dialog:modal")).toHaveCount(0);
  await page.waitForTimeout(1_000);
  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname, T).toBe(antes);
}

/** Ninguno de sus botones a la vista queda bajo otra ventana, y tiene el foco. */
async function encima(ventana: Locator) {
  await expect(ventana).toBeVisible(T);
  await expect
    .poll(
      () =>
        ventana.evaluate((d) => {
          const botones = [...d.querySelectorAll<HTMLElement>("button")].filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight;
          });
          const tapados = botones.filter((b) => {
            const r = b.getBoundingClientRect();
            const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            // Lo que no sea de otra ventana (una fila que se desplaza por dentro) no la tapa.
            return x?.closest("dialog") !== d;
          });
          return {
            hay: botones.length > 0,
            tapados: tapados.length,
            foco: d.contains(document.activeElement),
          };
        }),
      T,
    )
    .toEqual({ hay: true, tapados: 0, foco: true });
}

for (const [equipo, viewport] of [
  ["computadora", { width: 1440, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const)
  test.describe(equipo, () => {
    test.use({ viewport });

    test("Mi servicio: el pedido de material sobre la ficha de la cirugía", async ({ page }) => {
      const e = await sembrarMiServicio();
      const dia = fecha(psql(`select '${e.lunes}'::date - 13`));
      const cx = uuid(
        psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                diagnostico_cie10, diagnostico_texto, procedimiento_planeado_cie9,
                procedimiento_planeado_texto, requiere_material, creado_en)
              select unidad_id, servicio_id, paciente_id, id, 'piso', 'programada', 'S52.5',
                     'Fractura de prueba', '79.35', 'Radio izquierdo', true, now() - interval '20 days'
                from public.estancias where id = '${e.piso}' returning id`),
      );
      const a = (h: number) =>
        `('${dia}'::timestamp + interval '${h} hours') at time zone app.zona_horaria_unidad('${e.unidadId}')`;
      const p = uuid(
        psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id,
                sala_id, fecha, turno, inicio, fin, cirugia_id, estado, espacio, origen)
              values ('${e.unidadId}', '${e.servicioId}', '${e.sh}', '${e.sala1}', '${dia}', 'matutino',
                ${a(8)}, ${a(10)}, '${cx}', 'programada', 1, 'mi_servicio') returning id`),
      );
      psql(`update public.cirugias set programacion_actual_id = '${p}' where id = '${cx}'`);
      await entrarJefe(page, e.j);
      await page.goto(`/quirofano?vista=dia&fecha=${dia}`);
      await expect(chip(page, p)).toBeVisible(T);
      await chip(page, p).click();
      const ficha = page.locator("[data-ms-ficha]");
      await expect(ficha).toBeVisible();
      await ficha
        .getByRole("button", { name: /material/i })
        .first()
        .click();
      const pedido = panelDeMaterial(page).last();
      const observaciones = pedido.getByRole("textbox", { name: /observaciones/i });
      await observaciones.fill("Placa larga de prueba");
      await encima(pedido);
      await salirYVolver(page, "/hoy");
      await encima(pedido);
      await expect(observaciones).toHaveValue("Placa larga de prueba");
      // Otra vez: el orden no se gasta.
      await salirYVolver(page, "/hoy");
      await encima(pedido);
      await expect(observaciones).toHaveValue("Placa larga de prueba");
      // Al cerrarla queda la ficha.
      await pedido.getByRole("button", { name: "Cerrar" }).first().click();
      await expect(page.locator("[data-panel-material]")).toHaveCount(0);
      await encima(ficha.locator("xpath=ancestor-or-self::dialog[1]"));
    });

    test("Piso: «Agregar pendiente» sobre la tarjeta del paciente", async ({ page }) => {
      const s = await sembrarCensoIngreso();
      const nombre = `Paciente Prueba Ventanas ${s.sufijo}`;
      const { estanciaId } = await pacienteEn(s, {
        nombre,
        cama: "201",
        pendientes: ["curacion"],
      });
      await entrarComoResidente(page, s);
      await page.goto(`/censo?paciente=${estanciaId}`);
      const tarjeta = tarjetaPaciente(page, nombre);
      await expect(tarjeta).toBeVisible(T);
      const agregar = tarjeta.locator("[data-agregar-pendiente]").filter({ visible: true }).first();
      await esperarHidratacion(agregar);
      await agregar.click();
      const hoja = page.locator("dialog:modal:not([data-tarjeta-paciente])");
      await encima(hoja);
      await salirYVolver(page, "/hoy");
      await encima(hoja);
      await page.keyboard.press("Escape");
      await expect(hoja).toHaveCount(0);
      await encima(tarjeta);
      // La que se abre después de volver también va encima.
      await salirYVolver(page, "/hoy");
      await encima(tarjeta);
      await agregar.click();
      await encima(hoja);
    });

    test("Acceso: el choque de guardado sobre «Fin de rotación»", async ({ page }) => {
      const j = await sembrarJefatura({});
      const residente = await idDe(j.servicioId, j.residente);
      psql(`select app.proteger_guardados('${j.servicioId}', 'acceso', true)`);
      const poner = (n: number) =>
        psql(`update public.residentes set rotante = true,
                fin_rotacion = app.hoy_del_servicio('${j.servicioId}') + ${n}
               where personal_id = '${residente}'`);
      poner(20);
      darPin(residente, PIN_DE_PRUEBA);
      await entrarJefe(page, j);
      await page.goto("/jefatura/accesos");
      const acciones = page.getByRole("button", { name: `Acciones para ${j.residente}` });
      await esperarHidratacion(acciones);
      await acciones.click();
      await page.getByRole("menuitem", { name: /fecha de fin/i }).click();
      const fin = page.getByRole("dialog", { name: "Fin de rotación" });
      await fin
        .locator("input")
        .fill(psql(`select app.hoy_del_servicio('${j.servicioId}') + 40`).trim());
      poner(60);
      await fin.getByRole("button", { name: "Guardar", exact: true }).click();
      const choque = page
        .locator("[data-prueba=choque-de-guardado]")
        .locator("xpath=ancestor::dialog[1]");
      await encima(choque);
      await salirYVolver(page, "/jefatura");
      await encima(choque);
      await page.keyboard.press("Escape");
      await expect(choque).toHaveCount(0);
      await encima(fin);
    });
  });
