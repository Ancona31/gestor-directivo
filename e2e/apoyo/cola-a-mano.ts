import { expect, type Locator, type Page } from "@playwright/test";
import { cajaVisible } from "./caja-visible";
import { abrirCola, arrastrarRaton, quieto, type Escenario } from "./mi-servicio-bloques";
import { esperarHidratacion } from "./reposo";
import { psql } from "./supabase";

/** Acomodar a mano la cola «Por programar» de consulta externa, con el ratón o con el dedo. */
const tocarCola = async (page: Page) => {
  const pestana = page
    .locator("[data-ms-tira-cola='externa'], [data-ms-pestana='externa']")
    .first();
  await expect(pestana).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(pestana);
  await abrirCola(page, "externa");
};
/** El asa de un renglón: se levanta sin esperar y se suelta arriba del otro. */
const arrastrarDedo = async (page: Page, desde: Locator, hasta: Locator) => {
  const cdp = await page.context().newCDPSession(page);
  const tocarEn = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const a = await cajaVisible(desde);
  const x = a.x + a.width / 2;
  const y = a.y + a.height / 2;
  await tocarEn("touchStart", x, y);
  await tocarEn("touchMove", x, y - 8);
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  const b = await cajaVisible(hasta);
  for (let i = 1; i <= 12; i++) await tocarEn("touchMove", x, y + ((b.y + 5 - y) * i) / 12);
  await tocarEn("touchEnd");
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
  await cdp.detach();
};

export function colaAMano(e: Escenario, telefono: boolean) {
  const guardado = () =>
    psql(`select coalesce(string_agg(cirugia_id::text, ',' order by posicion), '') from public.cola_orden
         where servicio_id = '${e.servicioId}' and cola = 'externa' and anulado_en is null`);
  const abrir = async (page: Page) => {
    await page.goto(`/quirofano?vista=${telefono ? "dia" : "semana"}&fecha=${e.dia(1)}`);
    if (telefono) {
      const boton = page.locator("[data-boton-por-programar]");
      await expect(boton).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(boton);
      await boton.click();
      await page.getByRole("dialog").locator("[data-ms-pestana='externa']").click();
    } else {
      await tocarCola(page);
      await page.locator("[data-ms-acomodar-boton]").click();
    }
    await quieto(page);
  };
  const enPantalla = (page: Page) =>
    page
      .locator("[data-ms-cola-item]:visible")
      .evaluateAll((l) => l.map((x) => x.getAttribute("data-ms-cola-item")!));
  /** Sube la segunda (o la tercera) al primer lugar. */
  const subir = async (page: Page, cual: number) => {
    const ids = await enPantalla(page);
    const fila = (id: string) => page.locator(`[data-ms-cola-item='${id}']:visible`);
    if (telefono)
      await arrastrarDedo(page, page.locator(`[data-ms-asa-de='${ids[cual]}']`), fila(ids[0]));
    else {
      const g = await arrastrarRaton(page, fila(ids[cual]), () => fila(ids[0]));
      const b = await cajaVisible(fila(ids[0]));
      await page.mouse.move(b.x + b.width / 2, b.y + 5, { steps: 4 });
      await g.soltar();
    }
    return [ids[cual], ...ids.filter((_, k) => k !== cual)];
  };
  return { guardado, abrir, enPantalla, subir };
}
