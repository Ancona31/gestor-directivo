import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { toquesChicos } from "./apoyo/telefono";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * «Laboratorios vencidos» (1264): desde «Mis solicitudes» quien la mandó pone la fecha del estudio
 * nuevo (Hoy, Ayer u otra) y, si quiere, lo adjunta. El aviso desaparece ahí y en «Solicitudes» del
 * jefe. A 390 y 1280, midiendo también 360 y 430, en claro y oscuro. Datos ficticios.
 * Con CAPTURAS_TEL=<carpeta>: capturas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);

const CAPTURAS = process.env.CAPTURAS_TEL;
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};

/** Una solicitud del médico cuyos laboratorios (hace 140 días) ya vencieron. */
async function sembrar() {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const medico = j.medicos[0];
  const hoy = psql(
    `select app.hoy_de_la_unidad(unidad_id) from public.servicios where id = '${servicioId}'`,
  );
  const menos = (n: number) => {
    const d = new Date(`${hoy}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const paciente = `Leticia Pech Moo ${randomUUID().slice(0, 4)}`;
  const cliente = await dispositivoDe(servicioId, medico);
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_externa", {
    p_paciente: {
      nss: `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      agregado: "1F1963OR",
      nombre: paciente,
      edad: 63,
    },
    p_cirugia: {
      diagnostico_cie10: "M17.1",
      diagnostico_texto: "Gonartrosis derecha",
      procedimiento_cie9: "81.54",
      procedimiento_texto: "Prótesis total de rodilla derecha",
      prioritaria: false,
      ruta: "con_ingreso",
      lado: "derecho",
    },
    p_protocolo: {
      laboratorios: { ok: true, fecha: menos(20) },
      vpo: { ok: true, fecha: menos(20) },
      vpa: { ok: true, fecha: menos(20) },
    },
    p_incapacidad: { tiene: false },
    p_material: { requiere: false },
    p_clave: randomUUID(),
  });
  expect(error).toBeNull();
  const solicitud = uuid(data as string);
  psql(
    `update public.solicitudes_externa set labs_fecha = labs_fecha - 120 where id = '${solicitud}'`,
  );
  const cirugia = uuid(
    psql(`select cirugia_id from public.solicitudes_externa where id = '${solicitud}'`),
  );
  const labs = () =>
    psql(`select labs_fecha from public.solicitudes_externa where id = '${solicitud}'`);
  return { j, medico, hoy, menos, solicitud, cirugia, labs };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

for (const t of [
  { nombre: "teléfono 390", ancho: 390, alto: 844, telefono: true, medir: [360, 390, 430] },
  { nombre: "escritorio 1280", ancho: 1280, alto: 800, telefono: false, medir: [1280] },
]) {
  test.describe(t.nombre, () => {
    const { userAgent, isMobile, hasTouch } = devices["iPhone 15"];
    test.use({
      viewport: { width: t.ancho, height: t.alto },
      reducedMotion: "reduce",
      ...(t.telefono ? { userAgent, isMobile, hasTouch } : {}),
    } as Parameters<typeof test.use>[0]);

    test("laboratorios vencidos: fecha nueva, archivo opcional y el aviso desaparece", async ({
      page,
      context,
    }) => {
      await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
      const e = await sembrar();
      // El detalle: una hoja en el teléfono; en la computadora, el panel de «Solicitudes».
      const encima = t.telefono ? "dialog[open]" : "[data-detalle]";
      const medir = async (nombre: string) => {
        for (const ancho of t.medir)
          for (const colorScheme of ["light", "dark"] as const) {
            await page.setViewportSize({ width: ancho, height: t.alto });
            await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
            await page.waitForTimeout(300);
            const donde = `${nombre} ${ancho} ${colorScheme}`;
            if (CAPTURAS) {
              mkdirSync(CAPTURAS, { recursive: true });
              await page.screenshot({
                path: `${CAPTURAS}/renovar-${nombre}-${ancho}-${colorScheme}.png`,
              });
            }
            expect(await colisiones(page, encima), donde).toEqual([]);
            if (t.telefono)
              expect(await toquesChicos(page, "dialog[open]"), `${donde}: toques`).toEqual([]);
          }
        await page.setViewportSize({ width: t.ancho, height: t.alto });
        await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      };

      await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.medico)}`);
      await expect(page).toHaveURL(/\/hoy$/);
      await page.goto("/quirofano/mis-solicitudes");
      const fila = page.locator(`[data-solicitud="${e.cirugia}"]:visible`);
      await expect(fila.locator("[data-necesita]")).toHaveText("Laboratorios vencidos");
      await fila.click({ position: { x: 24, y: 18 } });
      const detalle = page.locator("[data-detalle-solicitud]");
      const renovar = detalle.locator('[data-renovar-estudio="laboratorios"]');
      await expect(renovar).toBeVisible();
      await expect(detalle.locator("[data-renovar-estudio]")).toHaveCount(1);
      const guardar = renovar.locator("[data-guardar-estudio]");
      await expect(guardar).toHaveCount(0);
      await expect(renovar.locator("[data-adjuntar]")).toBeVisible();
      await medir("vencido");

      // Una fecha que también venció no se puede guardar; ayer sí.
      const otra = renovar.locator('[data-fecha="laboratorios"]');
      await otra.fill(e.menos(120));
      await expect(renovar).toContainText("Con esa fecha también venció");
      await expect(guardar).toHaveCount(0);
      await renovar.getByRole("button", { name: "Ayer" }).click();
      await expect(renovar).toContainText("vigente hasta el");
      await medir("elegida");

      // El archivo, si quiere: se sube al elegirlo y queda en los archivos del protocolo.
      await renovar.locator("[data-adjuntar]").click();
      const [selector] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.locator('[data-subir="laboratorios"] [data-elegir="pdf"]').click(),
      ]);
      await selector.setFiles({
        name: "laboratorios.pdf",
        mimeType: "application/pdf",
        buffer: PDF,
      });
      await expect(
        detalle
          .locator('[data-archivos-punto="laboratorios"]')
          .getByRole("button", { name: "Ver" }),
      ).toBeVisible({ timeout: 20_000 });

      // Subir el archivo no perdió la fecha elegida.
      await guardar.click();
      await expect(detalle.getByRole("status")).toContainText("Laboratorios: quedó con fecha del");
      await expect(renovar).toHaveCount(0);
      await expect(detalle).not.toContainText("Laboratorios vencidos");
      expect(e.labs()).toBe(e.menos(1));
      await medir("guardado");
      await page.keyboard.press("Escape");
      await expect(fila).toBeVisible();
      await expect(page.locator("[data-necesita]")).toHaveCount(0);

      // El jefe la ve vigente en «Solicitudes».
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await page.locator(`[data-solicitud="${e.cirugia}"]:visible`).first().click();
      const punto = page
        .locator(".cs-ptab tr", { hasText: "Laboratorios" })
        .locator("[data-estado]");
      await expect(punto).toHaveAttribute("data-estado", "vigente");
    });
  });
}
