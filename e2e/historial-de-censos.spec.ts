import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { capturarPdfs, simularImpresora, textoDePdf } from "./apoyo/impresion";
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

/**
 * Historial de censos (k1; 0680; docs/especificacion/origen/historial-de-censos.md): la tarea toma
 * la copia del censo del día (aquí se llama a mano, como la llamaría pg_cron a las 07:00); después
 * el paciente cambia y la copia no; el jefe llega desde el tablero a «Censos anteriores», navega año
 * → mes → día, ve el censo congelado y lo imprime con la hoja del censo impreso. El residente no
 * entra ni por la URL. Datos ficticios. Con CAPTURAS_K1=1 deja capturas de teléfono y escritorio y
 * el PDF en docs/estado/reportes/k1-capturas/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 240_000 });

const ESCRITORIO = { width: 1280, height: 900 };
const TELEFONO = { width: 390, height: 844 };
const CAPTURAS = resolve("docs/estado/reportes/k1-capturas");

const nss = () => `96${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

interface Piso {
  j: Jefatura;
  sufijo: string;
  estancias: string[];
  hoy: string;
}

/**
 * La copia de hoy, tomada AHORA con la función de la tarea. pg_cron corre cada minuto en el stack
 * local y pudo tomarla antes de que la prueba ingresara a sus pacientes: esa (solo de la prueba,
 * como postgres) se retira primero, en la misma transacción, con el candado de la tabla.
 */
function tomarCopiaDeHoy(servicioId: string): string {
  const id = uuid(servicioId);
  return psql(`begin;
    lock table public.censos_diarios in share row exclusive mode;
    alter table public.censos_diarios disable trigger fijo;
    delete from public.censos_diarios where servicio_id = '${id}';
    alter table public.censos_diarios enable trigger fijo;
    select app.tomar_censo_diario_servicio('${id}');
    commit;`)
    .split("\n")
    .filter((l) => l === "t" || l === "f")
    .join("");
}

/** Una copia de otro año (2025), hecha de la de hoy: para navegar entre años. */
function copiaDeOtroAnio(servicioId: string, fecha: string) {
  psql(`insert into public.censos_diarios (unidad_id, servicio_id, fecha, zona_horaria, programado_para,
          tomado_en, servicio_nombre, pacientes, contenido)
        select unidad_id, servicio_id, '${fecha}', zona_horaria,
               ('${fecha}'::date + time '07:00') at time zone zona_horaria,
               ('${fecha}'::date + time '07:00') at time zone zona_horaria,
               servicio_nombre, pacientes, contenido
          from public.censos_diarios where servicio_id = '${uuid(servicioId)}'
         order by fecha desc limit 1`);
}

async function piso(): Promise<Piso> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const estancias: string[] = [];
  for (const [i, cama] of ["201", "202"].entries()) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Copia ${["Uno", "Dos"][i]} ${sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1960OR",
      p_diagnostico_cie10: "S72.0",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "derecho",
      p_cama: cama,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: true,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    estancias.push((data as { estancia_id: string }).estancia_id);
  }
  expect(tomarCopiaDeHoy(j.servicioId)).toBe("t");
  const hoy = psql(
    `select fecha from public.censos_diarios where servicio_id = '${uuid(j.servicioId)}' order by fecha desc limit 1`,
  );
  return { j, sufijo, estancias, hoy };
}

async function entrarJefe(browser: Browser, p: Piso, viewport = ESCRITORIO): Promise<Page> {
  const ctx = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(p.j.correo);
  await page.getByLabel("Contraseña").fill(p.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

async function foto(page: Page, nombre: string) {
  if (!process.env.CAPTURAS_K1) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.jpg`, type: "jpeg", quality: 80 });
}

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const mayuscula = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

test("la copia del día no cambia; el jefe navega año, mes y día, la ve y la imprime", async ({
  browser,
}) => {
  const p = await piso();
  const [anio, mes, dia] = p.hoy.split("-");
  const nombreMes = mayuscula(MESES[Number(mes) - 1]);
  // La tarea no toma otra el mismo día.
  expect(tomarCopiaDeHoyOtraVez(p.j.servicioId)).toBe("f");

  // Después de la copia, el paciente cambia: de nombre y de cama.
  const uno = `Paciente Copia Uno ${p.sufijo}`;
  const cambiado = `Paciente Cambiado ${p.sufijo}`;
  psql(`update public.pacientes set nombre_completo = '${cambiado}'
         where id = (select paciente_id from public.estancias where id = '${uuid(p.estancias[0])}')`);
  psql(`update public.estancias set cama = '209' where id = '${uuid(p.estancias[0])}'`);
  copiaDeOtroAnio(p.j.servicioId, "2025-03-14");

  const page = await entrarJefe(browser, p);
  // Desde el tablero (bloque Piso).
  const enlace = page.locator('[data-bloque="piso"] [data-censos-anteriores]');
  await expect(enlace).toBeVisible({ timeout: 20_000 });
  await foto(page, "escritorio-1-tablero");
  await enlace.click();
  await expect(page).toHaveURL(/\/jefatura\/censos$/);
  const indice = page.locator("[data-historial-censos]");
  await expect(indice.getByRole("region", { name: anio, exact: true })).toBeVisible();
  await expect(indice.getByRole("region", { name: "2025", exact: true })).toBeVisible();
  await expect(page.locator("[data-historial-inicio]")).toContainText(
    "El historial empieza el 14 de marzo de 2025",
  );
  await foto(page, "escritorio-2-anios-y-meses");

  // Año → mes.
  await indice
    .getByRole("region", { name: anio, exact: true })
    .getByRole("link", { name: new RegExp(`^${nombreMes} de ${anio}`) })
    .click();
  await expect(page).toHaveURL(new RegExp(`/jefatura/censos/${anio}/${mes}$`));
  await expect(page.locator(`[data-dia-con-censo="${p.hoy}"]`)).toBeVisible();
  await foto(page, "escritorio-3-dias-del-mes");

  // Mes → día.
  await page.locator(`[data-dia-con-censo="${p.hoy}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/jefatura/censos/${anio}/${mes}/${dia}$`));
  const censo = page.locator(`[data-censo-copia="${p.hoy}"]`);
  await expect(censo).toBeVisible();
  await expect(page.locator("[data-copia-tomada]").first()).toContainText("Copia de solo lectura");
  await expect(page.locator("[data-copia-tomada]").first()).toContainText(
    /Tomado (tarde, )?(el \d+ de \S+ )?a las? \d/,
  );
  // La copia: como estaba al tomarla.
  await expect(censo.getByText(uno)).toBeVisible();
  await expect(censo.getByText(cambiado)).toHaveCount(0);
  await expect(censo.locator(`[data-paciente-copia="${p.estancias[0]}"]`)).toContainText("201");
  await expect(censo.locator('[data-cifra-copia="a-cargo"]')).toContainText("2");
  await foto(page, "escritorio-4-censo-del-dia");

  // Imprimir: la hoja del censo impreso, con los datos de la copia.
  await page.evaluate(simularImpresora);
  const ruta = `/api/censo/historial/${p.hoy}/impreso`;
  const { servidos, soltar } = await capturarPdfs(page, `**${ruta}`);
  try {
    await page.locator("[data-imprimir-copia]").click();
    const hoja = page.getByRole("dialog", { name: new RegExp(`^Censo del ${Number(dia)} de`) });
    await expect(hoja).toBeVisible();
    await expect(hoja.locator("[data-vista-previa-copia]")).not.toHaveAttribute(
      "aria-busy",
      "true",
      { timeout: 45_000 },
    );
    await expect.poll(() => servidos.length, { timeout: 45_000 }).toBeGreaterThan(0);
    await expect(hoja.locator("[data-hoja-previa]").first()).toBeVisible({ timeout: 45_000 });
    await expect(hoja.getByText("Generando la vista previa")).toHaveCount(0, { timeout: 45_000 });
    await foto(page, "escritorio-5-imprimir");
    const boton = hoja.locator("[data-imprimir-copia-modal]");
    await expect(boton).toBeEnabled({ timeout: 20_000 });
    await boton.click();
    await expect
      .poll(
        () =>
          page.evaluate(
            () => (window as unknown as { __impresion: { llamadas: number } }).__impresion.llamadas,
          ),
        { timeout: 45_000 },
      )
      .toBe(1);
  } finally {
    await soltar();
  }
  const pdf = servidos[0].pdf;
  const texto = await textoDePdf(pdf);
  const plano = texto.replace(/\s+/g, " ");
  expect(plano).toContain("Copia del censo del");
  expect(plano).toContain("solo lectura");
  expect(plano.replace(/\s+/g, "")).toContain(uno.replace(/\s+/g, ""));
  expect(plano).not.toContain(cambiado);
  if (process.env.CAPTURAS_K1) {
    mkdirSync(CAPTURAS, { recursive: true });
    writeFileSync(`${CAPTURAS}/censo-copia-e2e.pdf`, pdf);
  }
  // La impresión queda en la bitácora de lecturas.
  expect(
    Number(
      psql(`select count(*) from auditoria.lecturas
             where servicio_id = '${uuid(p.j.servicioId)}' and objeto_tipo = 'censo_historico'
               and accion = 'exportar'`),
    ),
  ).toBeGreaterThanOrEqual(1);

  // Otro año: índice → 2025 → marzo → 14.
  await page.goto("/jefatura/censos");
  await page
    .getByRole("region", { name: "2025", exact: true })
    .getByRole("link", { name: /^Marzo de 2025/ })
    .click();
  await expect(page).toHaveURL(/\/jefatura\/censos\/2025\/03$/);
  // Del 14 (inicio del historial) al 31; el 15 no tiene copia y no lleva enlace.
  await expect(page.locator("[data-dia-sin-censo='2025-03-15']")).toBeVisible();
  await expect(page.locator("[data-dia-sin-censo='2025-03-15'] a")).toHaveCount(0);
  await expect(page.locator("[data-dia-sin-censo='2025-03-13']")).toHaveCount(0);
  await page.locator("[data-dia-con-censo='2025-03-14']").click();
  await expect(page.locator("[data-censo-copia='2025-03-14']")).toBeVisible();
  await expect(page.locator("[data-copia-tomada]").first()).toContainText("Tomado a las 7:00");
  // Al día siguiente con copia, con un toque.
  await page.locator(`[data-dia-siguiente="${p.hoy}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/jefatura/censos/${anio}/${mes}/${dia}$`));
  await page.context().close();

  // En el teléfono: las mismas pantallas.
  if (process.env.CAPTURAS_K1) {
    const tel = await entrarJefe(browser, p, TELEFONO);
    await foto(tel, "telefono-1-tablero");
    await tel.goto("/jefatura/censos");
    await expect(tel.locator("[data-historial-censos]")).toBeVisible();
    await foto(tel, "telefono-2-anios-y-meses");
    await tel.goto(`/jefatura/censos/${anio}/${mes}`);
    await foto(tel, "telefono-3-dias-del-mes");
    await tel.goto(`/jefatura/censos/${anio}/${mes}/${dia}`);
    await expect(tel.locator(`[data-censo-copia="${p.hoy}"]`)).toBeVisible();
    await foto(tel, "telefono-4-censo-del-dia");
    await tel.context().close();
  }
});

function tomarCopiaDeHoyOtraVez(servicioId: string): string {
  return psql(`select app.tomar_censo_diario_servicio('${uuid(servicioId)}')`);
}

test("el residente no entra al historial ni pide el PDF de una copia", async ({ browser }) => {
  const p = await piso();
  // Ni la RLS: su sesión no lee ninguna copia (antes del navegador: el enlace es de un solo uso).
  const d = await dispositivoDe(p.j.servicioId, p.j.residente);
  const { data, error } = await d.from("censos_diarios").select("id");
  expect(error).toBeNull();
  expect(data ?? []).toHaveLength(0);
  const ctx = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(p.j.servicioId, p.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.goto("/jefatura/censos");
  await page.waitForLoadState("load");
  await expect(page).not.toHaveURL(/\/jefatura\/censos/);
  await expect(page.locator("[data-historial-censos]")).toHaveCount(0);
  const [anio, mes, dia] = p.hoy.split("-");
  await page.goto(`/jefatura/censos/${anio}/${mes}/${dia}`);
  await page.waitForLoadState("load");
  await expect(page.locator("[data-censo-copia]")).toHaveCount(0);
  await expect(page.getByText(`Paciente Copia Uno ${p.sufijo}`)).toHaveCount(0);
  const r = await page.request.get(`/api/censo/historial/${p.hoy}/impreso`);
  expect(r.status()).toBe(403);
  expect(r.headers()["content-type"] ?? "").not.toContain("application/pdf");
  await ctx.close();
});
