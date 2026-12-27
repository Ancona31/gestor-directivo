import { mkdirSync } from "node:fs";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * «Actualizar hoy» deja corregir el motivo escrito (Ángel, 27 dic; 1442): sale ya escrito, se guarda
 * con la opción que se toque y «Deshacer» lo regresa. Sin tocarlo, todo sigue igual. Si otra persona
 * lo cambió, avisa. CAPTURAS_MOTIVO=<carpeta> guarda las capturas.
 */
test.skip(!haySupabase, motivoSinSupabase);

const CAPTURAS = process.env.CAPTURAS_MOTIVO;
const QUIEN = "Por petición del médico de base";
const MOTIVO =
  "para impregnación antibiótica con dos esquemas y vigilancia de la herida, en espera del cultivo de secreción";
const TAMANOS = [
  { ancho: 390, alto: 844 },
  { ancho: 1280, alto: 900 },
] as const;

let s: ServicioCenso;
let otra: Awaited<ReturnType<typeof dispositivoDe>>;
const pacientes: Record<string, string> = {};
const uuid = (t: string) => {
  if (!/^[0-9a-f-]{36}$/.test(t)) throw new Error("uuid no válido");
  return t;
};
const guardado = (id: string) =>
  psql(
    `select estado || '|' || coalesce(estado_motivo, '') from public.estancias where id = '${uuid(id)}'`,
  );

test.beforeAll(async () => {
  test.setTimeout(300_000);
  s = await sembrarCensoIngreso();
  // Con quien no entra al navegador: su enlace nuevo revocaría este aparato.
  otra = await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  let cama = 500;
  for (const { ancho } of TAMANOS)
    for (const caso of ["Corrige", "Igual", "Choque", "Conjunto"]) {
      const { estanciaId } = await pacienteEn(s, {
        nombre: `Paciente Ficticio ${caso}${ancho} ${s.sufijo}`,
        cama: String(++cama),
        ingresoHaceHoras: 72,
        estado: "en_evolucion",
        motivo: caso === "Igual" ? "Manejo médico" : `${QUIEN}: ${MOTIVO}`,
      });
      pacientes[`${caso}${ancho}`] = estanciaId;
      if (caso === "Conjunto") {
        const { error } = await otra.schema("app").rpc("fn_manejo_conjunto", {
          p_estancia: estanciaId,
          p_servicio: "Medicina Interna",
          p_motivo: "Descontrol de azúcar",
        } as never);
        if (error) throw new Error(error.message);
      }
    }
});

async function entrar(browser: Browser, { ancho, alto }: (typeof TAMANOS)[number]) {
  const telefono = ancho < 600;
  const ctx = await browser.newContext({
    ...(telefono ? { userAgent: devices["Pixel 7"].userAgent } : {}),
    viewport: { width: ancho, height: alto },
    hasTouch: telefono,
    isMobile: telefono,
    deviceScaleFactor: CAPTURAS ? 2 : 1,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  return { ctx, page };
}

const renglon = (page: Page) => page.locator('[data-campo="motivo-estado"]');
const opcion = (page: Page, nombre: RegExp) =>
  page
    .getByRole("button", { name: nombre })
    .or(page.getByRole("radio", { name: nombre }))
    .first();

async function abrir(page: Page, id: string) {
  await page.goto(`/censo?paciente=${id}`);
  await page.goto(`/censo/${id}/actualizar`);
  await expect(renglon(page)).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(renglon(page));
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

for (const t of TAMANOS) {
  test(`${t.ancho}: el motivo sale escrito, se corrige con la opción y «Deshacer» lo regresa`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { ctx, page } = await entrar(browser, t);
    const id = pacientes[`Corrige${t.ancho}`];
    await abrir(page, id);
    await expect(page.getByLabel(`Motivo · ${QUIEN}`)).toHaveValue(MOTIVO);
    // Se lee completo, sin desplazarse dentro del renglón.
    expect(
      await renglon(page).evaluate((x) => x.scrollHeight - x.clientHeight),
    ).toBeLessThanOrEqual(1);
    await foto(page, `motivo-${t.ancho}`);
    await renglon(page).fill("en espera del cultivo; si es negativo, alta");
    await foto(page, `corregido-${t.ancho}`);
    await opcion(page, /^Mejoró/).click();
    await expect
      .poll(() => guardado(id), { timeout: 20_000 })
      .toBe(`en_evolucion|${QUIEN}: en espera del cultivo; si es negativo, alta`);
    await page.getByRole("button", { name: "Deshacer" }).first().click();
    await expect
      .poll(() => guardado(id), { timeout: 20_000 })
      .toBe(`en_evolucion|${QUIEN}: ${MOTIVO}`);
    await ctx.close();
  });

  test(`${t.ancho}: sin tocarlo todo sigue igual, en los mismos toques`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { ctx, page } = await entrar(browser, t);
    const id = pacientes[`Igual${t.ancho}`];
    await abrir(page, id);
    await expect(page.getByLabel("Motivo", { exact: true })).toHaveValue("Manejo médico");
    await opcion(page, /^Ya puede irse/).click();
    await expect
      .poll(() => guardado(id), { timeout: 20_000 })
      .toBe("listo_para_alta|Ya puede irse (actualización diaria)");
    expect(
      psql(
        `select count(*) from public.pendiente_actualizaciones where estancia_id = '${uuid(id)}' and motivo_de is not null`,
      ),
    ).toBe("0");
    await ctx.close();
  });

  test(`${t.ancho}: si otra persona ya lo cambió, avisa y no lo pisa`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { ctx, page } = await entrar(browser, t);
    const id = pacientes[`Choque${t.ancho}`];
    await abrir(page, id);
    await renglon(page).fill("lo mío");
    const { error } = await otra.schema("app").rpc("fn_cambiar_estado", {
      p_estancia: id,
      p_estado: "en_evolucion",
      p_motivo: `${QUIEN}: lo de otra persona`,
    } as never);
    expect(error).toBeNull();
    await opcion(page, /^Sigue igual/).click();
    await expect(page.getByText(/cambió mientras lo veías.*lo de otra persona/)).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, `aviso-${t.ancho}`);
    expect(guardado(id)).toBe(`en_evolucion|${QUIEN}: lo de otra persona`);
    await expect(renglon(page), "lo escrito no se pierde").toHaveValue("lo mío");
    await ctx.close();
  });

  test(`${t.ancho}: en manejo conjunto se corrige el motivo, no el servicio`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { ctx, page } = await entrar(browser, t);
    const id = pacientes[`Conjunto${t.ancho}`];
    await abrir(page, id);
    await expect(page.getByLabel("Motivo · Manejo conjunto con Medicina Interna")).toHaveValue(
      "Descontrol de azúcar",
    );
    await renglon(page).fill("Ajuste de insulina");
    await opcion(page, /^Sigue igual/).click();
    await expect
      .poll(
        () =>
          psql(`select servicio_conjunto || ': ' || motivo from public.manejos_conjuntos
                 where estancia_id = '${uuid(id)}' and concluido_en is null`),
        { timeout: 20_000 },
      )
      .toBe("Medicina Interna: Ajuste de insulina");
    await ctx.close();
  });
}
