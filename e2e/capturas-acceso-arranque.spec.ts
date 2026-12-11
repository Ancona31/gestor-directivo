import { resolve } from "node:path";
import { expect, test, type Browser } from "@playwright/test";
import { guardarCaptura } from "./apoyo/captura";
import {
  crearEnlacePersona,
  ipDePrueba,
  haySupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Capturas de lo visual nuevo de la auditoría de arranque de Acceso: el aviso rojo de Jefatura ›
 * Accesos (en la copia de la app sin ACCESO_PIMIENTA), la dirección del hospital con «Cambiar
 * dirección…» y su confirmación, y el contador con los días que faltan. A 360 y 390 (claro y
 * oscuro) y 1280, con nombres largos (nada se encima ni se recorta). Solo con CAPTURAS_ACCESO=1.
 * Datos ficticios.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(300_000);

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-arranque");
const PUERTO = Number(process.env.E2E_PUERTO ?? 3100);
const NORMAL = `http://127.0.0.1:${PUERTO}`;
const SIN_PIMIENTA = `http://127.0.0.1:${Number(process.env.E2E_PUERTO_SIN_PIMIENTA ?? PUERTO + 2)}`;

const TAMANOS = [
  { nombre: "360-claro", width: 360, tema: "light" },
  { nombre: "360-oscuro", width: 360, tema: "dark" },
  { nombre: "390-claro", width: 390, tema: "light" },
  { nombre: "390-oscuro", width: 390, tema: "dark" },
  { nombre: "1280-claro", width: 1280, tema: "light" },
] as const;

async function sembrar() {
  const j = await sembrarJefatura();
  psql(`update public.servicios set nombre = 'Traumatología y Ortopedia Pediátrica' where id = '${j.servicioId}';
        update public.unidades set nombre = 'Hospital General Regional de Especialidades Número Uno (demo)'
         where id = (select unidad_id from public.servicios where id = '${j.servicioId}')`);
  // Alguien con su enlace de antes, y el plazo que empezó hace 25 días: faltan 5.
  await crearEnlacePersona(j.servicioId, j.residente, { pin: null });
  psql(`update privado.transicion_acceso
           set plazo_desde = now() - interval '25 days', enlaces_hasta = app.hoy_del_servicio(servicio_id) + 5
         where servicio_id = '${j.servicioId}'`);
  return j;
}

async function abrir(browser: Browser, base: string, t: (typeof TAMANOS)[number]) {
  const contexto = await browser.newContext({
    baseURL: base,
    viewport: { width: t.width, height: t.width >= 1000 ? 900 : 800 },
    deviceScaleFactor: 2,
    colorScheme: t.tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { contexto, page: await contexto.newPage() };
}

for (const t of TAMANOS) {
  test(`capturas de la auditoría de arranque (${t.nombre})`, async ({ browser }) => {
    const j = await sembrar();
    for (const base of [NORMAL, SIN_PIMIENTA]) {
      const { contexto, page } = await abrir(browser, base, t);
      await page.goto("/entrar");
      await page.getByLabel("Correo").fill(j.correo);
      await page.getByLabel("Contraseña").fill(j.contrasena);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page).toHaveURL(/\/jefatura$/);
      await page.goto("/jefatura/accesos");
      await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
      await page.waitForTimeout(600);
      if (base === SIN_PIMIENTA) {
        await expect(page.locator("[data-faltas-del-acceso]")).toBeVisible();
        await guardarCaptura(page, `${RAIZ}/${t.nombre}-aviso-rojo`, { completa: false });
      } else {
        await expect(page.locator("[data-plazo-enlaces]")).toContainText("faltan 5 días");
        await page.locator("[data-direccion]").scrollIntoViewIfNeeded();
        await guardarCaptura(page, `${RAIZ}/${t.nombre}-contador-y-direccion`, { completa: false });
        await page.getByRole("button", { name: "Cambiar dirección…" }).click();
        await expect(
          page.getByRole("alertdialog", { name: "¿Cambiar la dirección del hospital?" }),
        ).toBeVisible();
        await page.waitForTimeout(500);
        await guardarCaptura(page, `${RAIZ}/${t.nombre}-cambiar-direccion`, { completa: false });
        await page.getByRole("button", { name: "Cancelar" }).click();
      }
      await contexto.close();
    }
  });
}
