import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { entrarDosPersonas, tarjetaDeChoque, TAMANOS } from "./apoyo/dos-personas";
import { uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { haySupabase, idDe, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Dos personas y la misma junta de la colegiada (1466 y siguientes), con el interruptor encendido solo en el hospital de
 * la prueba: Ana, jefa, y Beto, su suplente y moderador, cada quien con su cuenta y su navegador. En lo mismo se dice qué
 * hay, quién y cuándo, y se elige; lo distinto se queda de los dos. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

/** Con MS_CAPTURAS=<carpeta>. Estas pantallas tienen animaciones que no terminan: se espera un momento fijo. */
async function capturar(page: Page, nombre: string) {
  if (!process.env.MS_CAPTURAS) return;
  mkdirSync(process.env.MS_CAPTURAS, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.MS_CAPTURAS}/${nombre}.png` });
}
const renglon = (page: Page, cual: "ahora" | "tuyo") =>
  tarjetaDeChoque(page).locator(`[data-choque-renglon=${cual}]`);
/** Sin avisos en vivo, la pantalla sigue como se abrió. */
const sinEnVivo = (page: Page) => page.routeWebSocket(/\/realtime\//, () => undefined);

/** Los dos moderan la colegiada; la junta de la semana pasada, cerrada, y la de la que viene, en curso. */
async function entrarALaJunta(browser: Browser, viewport: { width: number; height: number }) {
  const x = await entrarDosPersonas(browser, viewport, true);
  const { e } = x;
  const beto = uuid(await idDe(e.servicioId, e.j.medicos[0]));
  psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, nombrado_por)
        values ('${e.unidadId}', '${e.servicioId}', '${beto}', '${e.servicioId}', '${e.jefePersonal}')`);
  const ciclo = (dias: number, cerrada: boolean) =>
    uuid(
      psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                                 limite_en, cerrada_en, cerrada_por)
            select '${e.unidadId}', '${e.servicioId}', j.id, s, daterange(s, s + 7), t - interval '1 day', t,
                   t + interval '3 hours', ${cerrada ? `t + interval '1 hour', '${e.jefePersonal}'` : "null, null"}
              from public.colegiada_juntas j, (select '${e.lunes}'::date + (${dias}) as s) x,
                   (select now() - interval '${cerrada ? "8 days" : "5 minutes"}' as t) y
             where j.unidad_id = '${e.unidadId}' and j.quitada_en is null limit 1
            on conflict (unidad_id, junta_id, semana) do update
              set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en,
                  cerrada_en = excluded.cerrada_en, cerrada_por = excluded.cerrada_por
            returning id`),
    );
  return { ...x, pasado: ciclo(-7, true), actual: ciclo(0, false) };
}

const compromiso = (e: Escenario, cicloId: string, texto: string) =>
  uuid(
    psql(`insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id,
                                                    texto, para_fecha, general, anotado_por)
          select '${e.unidadId}', '${e.servicioId}', '${cicloId}', s.id, '${texto}', '${e.lunes}'::date - 3, true,
                 '${e.jefePersonal}'
            from public.servicios_hospital s where s.unidad_id = '${e.unidadId}' and s.abreviatura = 'BS'
                 and s.quitado_en is null
          returning id`),
  );

// La junta pasada se lleva en pantalla grande (quirofano-colegiada-mesa.md §3): no hay versión de teléfono.
test("computadora: un compromiso que otra persona ya revisó", async ({ browser }) => {
  const { e, paginas, pasado, cerrar } = await entrarALaJunta(browser, TAMANOS[0][1]);
  const id = compromiso(e, pasado, "Dos paquetes de sangre");
  const estado = () =>
    psql(`select k.estado || '|' || coalesce((k.revisado_por = '${e.jefePersonal}')::text, '-')
            from public.colegiada_compromisos k where k.id = '${id}'`);
  await sinEnVivo(paginas[1]);
  const [ana, beto] = await Promise.all(
    paginas.map(async (page) => {
      await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
      await page.locator('.mesa-pasos button[aria-label^="Paso 1:"]').click();
      await expect(page.locator(`[data-compromiso="${id}"]`)).toBeVisible();
      return page;
    }),
  );
  const boton = (page: Page, cual: "si" | "no") =>
    page.locator(`[data-compromiso="${id}"] [data-revision="${cual}"]`);

  await boton(ana, "si").click();
  await expect.poll(estado).toBe("cumplido|true");
  await boton(beto, "no").click();
  const t = tarjetaDeChoque(beto);
  await expect(t.getByRole("heading", { name: "Ese compromiso ya se revisó" })).toBeVisible();
  await expect(t).toContainText("Dos paquetes de sangre");
  await expect(renglon(beto, "ahora")).toContainText("Cumplido");
  await expect(renglon(beto, "tuyo")).toContainText("No cumplido");
  await expect(renglon(beto, "tuyo")).toContainText("Al abrir decía por revisar");
  await capturar(beto, "choque-compromiso-computadora");
  await t.getByRole("button", { name: "Dejar cumplido" }).click();
  await expect(boton(beto, "si")).toHaveAttribute("aria-pressed", "true");
  expect(estado()).toBe("cumplido|true");
  // Ya lo vio: ahora sí, lo suyo.
  await boton(beto, "no").click();
  await expect.poll(estado).toBe("no_cumplido|false");
  await expect(tarjetaDeChoque(beto)).toHaveCount(0);
  await cerrar();
});
