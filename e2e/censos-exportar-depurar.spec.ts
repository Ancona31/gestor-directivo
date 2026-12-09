import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { leerZip } from "../src/lib/servidor/zip";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Censos anteriores: exportar, depurar y límite (m1; 0691; Ángel, 8 dic). El jefe exporta un día
 * (PDF) y un mes (ZIP con un PDF por día); la depuración se bloquea si falta exportar, si el mes es
 * de los últimos 12 o si el PIN no es el suyo; con todo en orden borra el mes y deja el registro.
 * El medidor avisa al 80 % y se pone en rojo al 100 % sin detener la copia diaria; el límite se
 * cambia en Jefatura › Servicio. El residente no exporta ni ve nada. Datos ficticios. Con
 * CAPTURAS_M1=1 deja capturas en docs/estado/reportes/m1-capturas/; con MEDIR_M1=1 mide el ZIP de
 * un mes de 31 días.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 300_000 });

const ESCRITORIO = { width: 1280, height: 900 };
const TELEFONO = { width: 390, height: 844 };
const CAPTURAS = resolve("docs/estado/reportes/m1-capturas");
const PIN = "4826";

const nss = () => `95${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};
const fechaSql = (x: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x)) throw new Error("fecha inválida");
  return x;
};

interface Piso {
  j: Jefatura;
  hoy: string;
}

/**
 * La copia de hoy, tomada AHORA (pg_cron pudo tomarla antes; esa, y solo esa, se retira primero
 * como postgres con el candado de la tabla). Con `hoy` nulo se retiran todas las del servicio.
 */
function tomarCopiaDeHoy(servicioId: string, hoy: string | null = null): string {
  const id = uuid(servicioId);
  const cual = hoy ? ` and fecha >= '${fechaSql(hoy)}'` : "";
  return psql(`begin;
    lock table public.censos_diarios in share row exclusive mode;
    alter table public.censos_diarios disable trigger fijo;
    delete from public.censos_diarios where servicio_id = '${id}'${cual};
    alter table public.censos_diarios enable trigger fijo;
    select app.tomar_censo_diario_servicio('${id}');
    commit;`)
    .split("\n")
    .filter((l) => l === "t" || l === "f")
    .join("");
}

/** Copias viejas (de 2024), hechas de la de hoy: lo que se exporta y se depura. */
function copiasViejas(servicioId: string, fechas: string[]) {
  for (const f of fechas.map(fechaSql))
    psql(`insert into public.censos_diarios (unidad_id, servicio_id, fecha, zona_horaria, programado_para,
            tomado_en, servicio_nombre, pacientes, contenido)
          select unidad_id, servicio_id, '${f}', zona_horaria,
                 ('${f}'::date + time '07:00') at time zone zona_horaria,
                 ('${f}'::date + time '07:00') at time zone zona_horaria,
                 servicio_nombre, pacientes, contenido
            from public.censos_diarios where servicio_id = '${uuid(servicioId)}'
           order by fecha desc limit 1`);
}

/** Copias que solo ocupan espacio (para el medidor): ~`mb` MB cada una, sin comprimir. */
function copiasDeRelleno(servicioId: string, fechas: string[], mb: number) {
  const n = Math.round((mb * 1024 * 1024) / 32);
  for (const f of fechas.map(fechaSql))
    psql(`insert into public.censos_diarios (unidad_id, servicio_id, fecha, zona_horaria, programado_para,
            tomado_en, servicio_nombre, pacientes, contenido)
          select c.unidad_id, c.servicio_id, '${f}', c.zona_horaria,
                 ('${f}'::date + time '07:00') at time zone c.zona_horaria,
                 ('${f}'::date + time '07:00') at time zone c.zona_horaria,
                 c.servicio_nombre, 0,
                 jsonb_build_object('censo', '{}'::jsonb, 'relleno',
                   (select string_agg(md5(i::text || random()::text), '') from generate_series(1, ${n}) i))
            from public.censos_diarios c where c.servicio_id = '${uuid(servicioId)}'
           order by c.fecha desc limit 1`);
}

/** PIN de la computadora del jefe (0597): el que pide la depuración. */
function darPinDeCuenta(personaId: string, pin: string) {
  if (!/^\d{4}$/.test(pin)) throw new Error("PIN de 4 dígitos");
  psql(`insert into privado.pines_cuenta (personal_id, unidad_id, servicio_id, hash)
        select p.id, p.unidad_id, p.servicio_id, extensions.crypt('${pin}', extensions.gen_salt('bf', 4))
          from public.personal p where p.id = '${uuid(personaId)}'
        on conflict (personal_id) do update set hash = excluded.hash, actualizado_en = now()`);
}

/** Servicio con `pacientes` ingresados (camas 301, 302…) y la copia de hoy. */
async function piso(pacientes = 1): Promise<Piso> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  for (let i = 0; i < pacientes; i++) await ingresar(d, 301 + i);
  expect(tomarCopiaDeHoy(j.servicioId)).toBe("t");
  const hoy = psql(
    `select fecha from public.censos_diarios where servicio_id = '${uuid(j.servicioId)}' order by fecha desc limit 1`,
  );
  return { j, hoy };
}

async function ingresar(d: Awaited<ReturnType<typeof dispositivoDe>>, cama: number) {
  const { error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: `Paciente Archivo ${randomUUID().slice(0, 6)}`,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1960OR",
    p_diagnostico_cie10: "S72.0",
    p_diagnostico_texto: "Fractura de prueba",
    p_lado: "derecho",
    p_cama: String(cama),
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: true,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
}

async function entrarJefe(browser: Browser, j: Jefatura, viewport = ESCRITORIO): Promise<Page> {
  const ctx = await browser.newContext({
    viewport,
    acceptDownloads: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

async function foto(page: Page, nombre: string) {
  if (!process.env.CAPTURAS_M1) return;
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

function contar(sql: string): number {
  return Number(psql(sql));
}

test("el jefe exporta un día y un mes, y depura con candados", async ({ browser }) => {
  const p = await piso();
  const sid = uuid(p.j.servicioId);
  copiasViejas(sid, ["2024-03-01", "2024-03-02", "2024-03-03", "2024-04-05"]);
  darPinDeCuenta(await idDe(sid, p.j.jefe), PIN);
  const [anioHoy, mesHoy] = p.hoy.split("-").map(Number);
  const mesActual = `${mayuscula(MESES[mesHoy - 1])} de ${anioHoy}`;

  const page = await entrarJefe(browser, p.j);
  await page.goto("/jefatura/censos");
  await expect(page.locator("[data-medidor='normal']")).toBeVisible();
  await expect(page.locator("[data-medidor-usado]")).toContainText("de 500 MB");
  await expect(page.locator("[data-medidor-aviso]")).toHaveCount(0);
  await expect(page.locator("[data-mes-exportado='si']")).toHaveCount(0);
  await foto(page, "escritorio-1-censos-anteriores");

  // Depurar bloqueado: sin exportar y reciente.
  await page.getByRole("button", { name: "Depurar almacenamiento" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.locator("[data-depurar-censos]")).toBeVisible();
  await foto(page, "escritorio-2-depurar-elegir");
  await dialogo.getByRole("button", { name: "Depurar Marzo de 2024" }).click();
  await expect(dialogo.locator("[data-depurar-bloqueado='sin_exportar']")).toContainText(
    "faltan 3 censos por exportar",
  );
  await expect(dialogo.locator("[data-depurar-confirmar]")).toHaveCount(0);
  await foto(page, "escritorio-3-depurar-sin-exportar");
  await dialogo.getByRole("button", { name: "Elegir otro periodo" }).click();
  await dialogo.getByRole("button", { name: `Depurar ${mesActual}` }).click();
  await expect(dialogo.locator("[data-depurar-bloqueado='reciente']")).toContainText(
    "Los últimos 12 meses no se depuran",
  );
  await expect(dialogo.locator("[data-depurar-confirmar]")).toHaveCount(0);
  await foto(page, "escritorio-4-depurar-reciente");
  await page.keyboard.press("Escape");
  await expect(dialogo).toHaveCount(0);

  // Exportar un día: un PDF con nombre claro, y queda registrado.
  await page.goto("/jefatura/censos/2024/03/01");
  await expect(page.locator("[data-censo-copia='2024-03-01']")).toBeVisible();
  await foto(page, "escritorio-5-dia-exportar");
  const [bajadaDia] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    page.locator("[data-exportar-dia='2024-03-01']").click(),
  ]);
  expect(bajadaDia.suggestedFilename()).toMatch(/^censo-ortopedia-e2e-[0-9a-f]+-2024-03-01\.pdf$/);
  const pdf = readFileSync((await bajadaDia.path()) as string);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(
    contar(`select count(*) from public.exportaciones_censos
             where servicio_id = '${sid}' and tipo = 'dia' and desde = '2024-03-01' and copias = 1`),
  ).toBe(1);

  // Exportar el mes: un ZIP con un PDF por día.
  await page.goto("/jefatura/censos/2024/03");
  await foto(page, "escritorio-6-mes-exportar");
  const inicio = Date.now();
  const [bajadaMes] = await Promise.all([
    page.waitForEvent("download", { timeout: 120_000 }),
    page.locator("[data-exportar-mes='2024-03']").click(),
  ]);
  expect(bajadaMes.suggestedFilename()).toMatch(/^censos-ortopedia-e2e-[0-9a-f]+-2024-03\.zip$/);
  const zip = leerZip(readFileSync((await bajadaMes.path()) as string));
  const ms = Date.now() - inicio;
  console.info(`[m1] ZIP de 3 días: ${ms} ms`);
  expect(zip.map((a) => a.nombre.replace(/^censo-ortopedia-e2e-[0-9a-f]+-/, ""))).toEqual([
    "2024-03-01.pdf",
    "2024-03-02.pdf",
    "2024-03-03.pdf",
  ]);
  for (const a of zip) {
    expect(a.crcBien).toBe(true);
    expect(Buffer.from(a.datos.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  }
  await expect
    .poll(() =>
      contar(`select count(*) from public.exportaciones_censos
               where servicio_id = '${sid}' and tipo = 'mes' and desde = '2024-03-01'
                 and hasta = '2024-03-31' and copias = 3`),
    )
    .toBe(1);

  // Exportar desde «Exportar un mes o un año» (abril), con su aviso.
  await page.goto("/jefatura/censos");
  await expect(page.locator("[data-mes-exportado='si']")).toHaveCount(1);
  await page.getByRole("button", { name: "Exportar un mes o un año" }).click();
  await expect(page.getByRole("dialog").locator("[data-exportar-censos]")).toBeVisible();
  await foto(page, "escritorio-7-exportar-modal");
  const [bajadaAbril] = await Promise.all([
    page.waitForEvent("download", { timeout: 120_000 }),
    page.getByRole("dialog").getByRole("button", { name: "Exportar Abril de 2024" }).click(),
  ]);
  expect(bajadaAbril.suggestedFilename()).toMatch(/-2024-04\.zip$/);
  expect(leerZip(readFileSync((await bajadaAbril.path()) as string))).toHaveLength(1);
  await expect(page.locator("[data-aviso-archivo]")).toContainText("Se exportó abril de 2024");
  await expect(page.locator("[data-mes-exportado='si']")).toHaveCount(2);

  // Depurar marzo: PIN malo, después el bueno.
  await page.getByRole("button", { name: "Depurar almacenamiento" }).click();
  await dialogo.getByRole("button", { name: "Depurar Marzo de 2024" }).click();
  await expect(dialogo.locator("[data-depurar-resumen]")).toContainText(
    "Se borrarán para siempre 3 censos de marzo de 2024",
  );
  await expect(dialogo.locator("[data-depurar-resumen]")).toContainText(
    "Esto no se puede deshacer",
  );
  const confirmar = dialogo.locator("[data-depurar-confirmar]");
  await expect(confirmar).toBeDisabled();
  await dialogo.getByLabel("Escribe DEPURAR para confirmar").fill("depurar");
  await dialogo.getByLabel("Tu PIN de la computadora").fill("1111");
  await foto(page, "escritorio-8-depurar-confirmar");
  await confirmar.click();
  await expect(dialogo.locator("[data-depurar-error]")).toContainText("PIN incorrecto");
  await expect(dialogo.locator("[data-depurar-error]")).toContainText("quedan 4 intentos");
  await foto(page, "escritorio-9-depurar-pin-malo");
  expect(
    contar(`select count(*) from public.censos_diarios
             where servicio_id = '${sid}' and fecha between '2024-03-01' and '2024-03-31'`),
  ).toBe(3);
  await dialogo.getByLabel("Tu PIN de la computadora").fill(PIN);
  await confirmar.click();
  await expect(page.locator("[data-aviso-archivo]")).toContainText(
    "Se depuró marzo de 2024: 3 censos",
  );
  await expect(page.locator("[data-depuracion='2024-03-01/2024-03-31']")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Censos de 2024" }).getByRole("link", { name: /^Marzo/ }),
  ).toHaveCount(0);
  await foto(page, "escritorio-10-depurado");
  expect(
    contar(`select count(*) from public.censos_diarios
             where servicio_id = '${sid}' and fecha between '2024-03-01' and '2024-03-31'`),
  ).toBe(0);
  expect(
    psql(`select tipo || '|' || desde || '|' || hasta || '|' || copias
            from public.depuraciones_censos where servicio_id = '${sid}'`),
  ).toBe("mes|2024-03-01|2024-03-31|3");
  // Abril y hoy siguen.
  expect(contar(`select count(*) from public.censos_diarios where servicio_id = '${sid}'`)).toBe(2);
  await page.context().close();

  if (process.env.CAPTURAS_M1) {
    const tel = await entrarJefe(browser, p.j, TELEFONO);
    await tel.goto("/jefatura/censos");
    await expect(tel.locator("[data-medidor]")).toBeVisible();
    await foto(tel, "telefono-1-censos-anteriores");
    await tel.getByRole("button", { name: "Depurar almacenamiento" }).click();
    await tel.getByRole("dialog").getByRole("button", { name: "Depurar Abril de 2024" }).click();
    await expect(tel.getByRole("dialog").locator("[data-depurar-resumen]")).toBeVisible();
    await foto(tel, "telefono-2-depurar");
    await tel.context().close();
  }
});

test("el medidor avisa al 80 %, se pone en rojo al 100 % y la copia diaria sigue", async ({
  browser,
}) => {
  const p = await piso();
  const sid = uuid(p.j.servicioId);
  copiasDeRelleno(sid, ["2024-05-01", "2024-05-02"], 21);
  const page = await entrarJefe(browser, p.j);
  await page.goto("/jefatura/censos");
  await expect(page.locator("[data-medidor='normal']")).toBeVisible();

  // Límite de 50 MB (el mínimo): 42 de 50 MB → aviso.
  psql(`update public.configuracion_servicio
           set banderas = banderas || '{"historial_censos": {"limite_mb": 50}}'::jsonb
         where servicio_id = '${sid}'`);
  await page.reload();
  await expect(page.locator("[data-medidor='aviso']")).toBeVisible();
  await expect(page.locator("[data-medidor-aviso='aviso']")).toContainText(/export/i);
  await expect(page.locator("[data-medidor-usado]")).toContainText("de 50 MB");
  await foto(page, "escritorio-11-medidor-aviso");

  // Una más: pasa del 100 % → rojo; la copia diaria se sigue tomando.
  copiasDeRelleno(sid, ["2024-05-03"], 21);
  expect(tomarCopiaDeHoy(sid, p.hoy)).toBe("t");
  await page.reload();
  await expect(page.locator("[data-medidor='lleno']")).toBeVisible();
  await expect(page.locator("[data-medidor-aviso='lleno']")).toContainText(
    "La copia de cada día se sigue tomando",
  );
  const porcentaje = await page
    .locator("[data-medidor-porcentaje]")
    .getAttribute("data-medidor-porcentaje");
  expect(Number(porcentaje)).toBeGreaterThanOrEqual(100);
  await foto(page, "escritorio-12-medidor-lleno");

  // El límite se cambia en Jefatura › Servicio (un toque) y el medidor vuelve a normal.
  await page.goto("/jefatura/servicio");
  const limite = page.locator("[data-limite-censos]");
  await expect(limite).toHaveAttribute("data-limite-censos", "50");
  await limite.getByRole("button", { name: /^1 GB/ }).click();
  await expect(page.locator("[data-limite-censos='1000']")).toBeVisible();
  await foto(page, "escritorio-13-limite-servicio");
  await page.goto("/jefatura/censos");
  await expect(page.locator("[data-medidor='normal']")).toBeVisible();
  await expect(page.locator("[data-medidor-usado]")).toContainText("de 1 GB");
  await page.context().close();
});

test("el residente no exporta, no depura ni ve el medidor", async ({ browser }) => {
  const p = await piso();
  const sid = uuid(p.j.servicioId);
  copiasViejas(sid, ["2024-03-01"]);
  // Ni la base: su sesión no lee el medidor ni depura.
  const d = await dispositivoDe(sid, p.j.residente);
  const { data: medidor } = await d.schema("app").rpc("almacenamiento_censos");
  expect(medidor).toBeNull();
  const { error } = await d.schema("app").rpc("fn_depurar_censos", {
    p_anio: 2024,
    p_mes: 3,
    p_pin: PIN,
    p_palabra: "DEPURAR",
    p_equipo: `\\x${"00".repeat(32)}`,
    p_descripcion: "prueba",
  });
  expect(error?.code).toBe("42501");
  const ctx = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(sid, p.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.goto("/jefatura/censos");
  await page.waitForLoadState("load");
  await expect(page).not.toHaveURL(/\/jefatura\/censos/);
  await expect(page.locator("[data-medidor]")).toHaveCount(0);
  const zip = await page.request.get("/api/censo/historial/mes/2024-03/zip");
  expect(zip.status()).toBe(403);
  expect(zip.headers()["content-type"] ?? "").not.toContain("application/zip");
  const dia = await page.request.get("/api/censo/historial/2024-03-01/impreso?descargar=1");
  expect(dia.status()).toBe(403);
  expect(
    contar(`select count(*) from public.exportaciones_censos where servicio_id = '${sid}'`),
  ).toBe(0);
  await ctx.close();
});

test("medición: ZIP de un mes de 31 días con 30 pacientes", async ({ browser }) => {
  test.skip(!process.env.MEDIR_M1, "Solo con MEDIR_M1=1");
  const p = await piso(30);
  const sid = uuid(p.j.servicioId);
  copiasViejas(
    sid,
    Array.from({ length: 31 }, (_, i) => `2024-01-${String(i + 1).padStart(2, "0")}`),
  );
  const page = await entrarJefe(browser, p.j);
  const inicio = Date.now();
  const r = await page.request.get("/api/censo/historial/mes/2024-01/zip", { timeout: 300_000 });
  const cuerpo = await r.body();
  const ms = Date.now() - inicio;
  expect(r.status()).toBe(200);
  const zip = leerZip(cuerpo);
  expect(zip).toHaveLength(31);
  const linea = `ZIP de 31 días con 30 pacientes: ${ms} ms, ${cuerpo.length} bytes (${Math.round(cuerpo.length / 31)} por PDF)`;
  console.info(`[m1] ${linea}`);
  mkdirSync(CAPTURAS, { recursive: true });
  writeFileSync(`${CAPTURAS}/medicion-zip.txt`, `${linea}\n`);
  await page.context().close();
});
