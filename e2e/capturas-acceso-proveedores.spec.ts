import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { llenarPersonas } from "./apoyo/agregar-personas";
import { guardarCaptura } from "./apoyo/captura";
import { colisiones } from "./apoyo/colisiones";
import {
  abrirHospital,
  crearCodigo,
  escribirCodigo,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import {
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Capturas de Proveedores en Jefatura › Accesos (maqueta docs/especificacion/origen/maquetas/
 * acceso-telegram.html, sección 9, aprobada el 10 dic) y de «Entregar códigos a los N que faltan»,
 * para la regla de colisiones del jefe: a 360 y 390 px, claro y oscuro (y 1280 px claro), cada
 * estado; ningún texto se encima, se recorta ni se parte a media palabra (apoyo/colisiones.ts lo
 * revisa en cada captura). Nombres y empresas largos a propósito. Solo con CAPTURAS_ACCESO=1.
 * Datos ficticios; Telegram es el simulador de las pruebas.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(600_000);
test.use({ actionTimeout: 20_000 });

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-proveedores");
const LARGO = "Lic. María de los Ángeles Fernández de Córdoba Villaseñor";
const EMPRESA_LARGA = "Distribuidora de Material de Osteosíntesis del Sureste, S.A. de C.V.";
const EMPRESA = "Osteosíntesis Demo, S.A.";

const VARIANTES = [
  { nombre: "360-claro", ancho: 360, alto: 780, tema: "light", movil: true },
  { nombre: "360-oscuro", ancho: 360, alto: 780, tema: "dark", movil: true },
  { nombre: "390-claro", ancho: 390, alto: 844, tema: "light", movil: true },
  { nombre: "390-oscuro", ancho: 390, alto: 844, tema: "dark", movil: true },
  { nombre: "1280-claro", ancho: 1280, alto: 860, tema: "light", movil: false },
] as const;

function uuid(valor: string): string {
  if (!/^[0-9a-f-]{36}$/.test(valor)) throw new Error("id inválido");
  return valor;
}

/** Un proveedor del servicio, como lo deja el alta de la jefatura. */
function sembrarProveedor(servicioId: string, nombre: string, empresa: string): string {
  const id = psql(`insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                   select unidad_id, id, 'proveedor', '${nombre.replace(/'/g, "''")}'
                     from public.servicios where id = '${uuid(servicioId)}'
                   returning id`);
  psql(`insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
        select p.id, p.unidad_id, p.servicio_id, '${empresa.replace(/'/g, "''")}'
          from public.personal p where p.id = '${uuid(id)}'`);
  return id;
}

function telefono(personaId: string, numero: string) {
  psql(`insert into privado.telefonos_personal (personal_id, unidad_id, servicio_id, telefono, actualizado_por)
        select id, unidad_id, servicio_id, '${numero}', id from public.personal where id = '${uuid(personaId)}'`);
}

/** El servicio de la maqueta: personal (uno con PIN) y, después, los proveedores de la 9A. */
async function sembrar(): Promise<Jefatura & { hospital: string }> {
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: "Dra. Nora Ficción Rey", grado: "R3", guardia: "A" }],
  });
  psql(`update public.servicios set nombre = 'Cirugía General' where id = '${j.servicioId}';
        update public.unidades set nombre = 'Hospital General de Zona (demo)'
         where id = (select unidad_id from public.servicios where id = '${j.servicioId}')`);
  darPin(await idDe(j.servicioId, j.medicos[0]), "246810");
  telefono(await idDe(j.servicioId, j.medicos[1]), "9995550134");
  return { ...j, hospital: sembrarHospital(j.servicioId) };
}

function sembrarProveedores(servicioId: string) {
  const pablo = sembrarProveedor(servicioId, "Lic. Pablo Representante Demo", EMPRESA);
  darPin(pablo, "482615");
  telefono(pablo, "9995550161");
  const rita = sembrarProveedor(servicioId, "Ing. Rita Ventas Ficticia", EMPRESA);
  crearCodigo(rita, "alta");
  telefono(rita, "9995550162");
  psql(`insert into public.envios_codigo (unidad_id, servicio_id, personal_id, codigo_id, tipo_codigo, canal,
                                          estado, telefono_final, pedido_por, creado_en)
        select c.unidad_id, c.servicio_id, c.personal_id, c.id, 'alta', 'telegram', 'entregado', '0162',
               (select j.id from public.personal j where j.servicio_id = c.servicio_id and j.tipo = 'jefe'),
               now() - interval '4 minutes'
          from privado.codigos_acceso c where c.personal_id = '${rita}'`);
  const saul = sembrarProveedor(
    servicioId,
    "Lic. Saúl Implantes Prueba",
    "Placas y Clavos Ejemplo",
  );
  crearCodigo(saul, "alta");
  const larga = sembrarProveedor(servicioId, LARGO, EMPRESA_LARGA);
  crearCodigo(larga, "alta");
  psql(`update privado.codigos_acceso set anulado_en = now(), anulado_motivo = 'fallos'
         where personal_id = '${larga}'`);
  return { saul, larga };
}

async function equipo(navegador: Browser, v: (typeof VARIANTES)[number]) {
  const contexto = await navegador.newContext({
    viewport: { width: v.ancho, height: v.alto },
    deviceScaleFactor: 2,
    isMobile: v.movil,
    hasTouch: v.movil,
    colorScheme: v.tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { contexto, page: await contexto.newPage() };
}

async function foto(page: Page, nombre: string, completa = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(650);
  expect(await colisiones(page), `colisiones en ${nombre}`).toEqual([]);
  await guardarCaptura(page, `${RAIZ}/${nombre}`, { completa });
}

async function aLaVista(l: Locator) {
  await l.scrollIntoViewIfNeeded();
}

for (const v of VARIANTES) {
  test(`capturas de proveedores en Jefatura (${v.nombre})`, async ({ browser }) => {
    const d = await sembrar();
    const { contexto, page } = await equipo(browser, v);
    const pre = v.nombre;
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(d.correo);
    await page.getByLabel("Contraseña").fill(d.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);

    // ── 9A sin proveedores ──
    await page.goto("/jefatura/accesos");
    const seccion = page.locator("[data-proveedores]");
    await expect(seccion.getByText("Aún no hay proveedores con acceso.")).toBeVisible();
    await aLaVista(seccion);
    await foto(page, `${pre}-01-sin-proveedores`);

    // ── 9A la lista, con nombre y empresa largos ──
    const { saul } = sembrarProveedores(d.servicioId);
    await page.reload();
    await expect(seccion.locator("li[data-persona]")).toHaveCount(4);
    await foto(page, `${pre}-02-lista`, true);
    await page.getByRole("button", { name: "Acciones para Lic. Pablo Representante Demo" }).click();
    await expect(page.getByRole("menuitem", { name: "Cambiar datos" })).toBeVisible();
    await foto(page, `${pre}-03-menu`);
    await page.getByRole("menuitem", { name: "Cambiar datos" }).click();
    const fichaPablo = page.getByRole("dialog", { name: "Lic. Pablo Representante Demo" });
    await expect(
      fichaPablo.getByText("Verá las solicitudes de material de esa empresa."),
    ).toBeVisible();
    await foto(page, `${pre}-04-cambiar-datos`);
    await fichaPablo.getByLabel("Empresa").fill("dist");
    await expect(fichaPablo.getByRole("option")).toHaveCount(1);
    await foto(page, `${pre}-05-cambiar-datos-sugerencia`);
    await fichaPablo.getByRole("button", { name: "Cancelar" }).click();

    // La ficha del nombre largo (empresa larga, código anulado).
    await seccion
      .locator("li[data-persona]", { hasText: LARGO })
      .getByRole("button", { name: new RegExp(`^${LARGO}`) })
      .click();
    const fichaLarga = page.getByRole("dialog", { name: LARGO });
    await expect(fichaLarga.getByText(`Proveedor · ${EMPRESA_LARGA}`)).toBeVisible();
    await foto(page, `${pre}-06-ficha`);
    await fichaLarga.getByText("Cambiar datos", { exact: true }).click();
    await expect(fichaLarga.getByRole("heading", { name: /^Datos de / })).toBeVisible();
    await foto(page, `${pre}-07-cambiar-datos-largo`);
    await fichaLarga.getByRole("button", { name: "Cancelar" }).click();
    await fichaLarga.getByText("Dar de baja…").click();
    await expect(page.getByRole("alertdialog")).toContainText("Lo que confirmó se conserva.");
    await foto(page, `${pre}-08-dar-de-baja`);
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();

    // ── 9B Agregar proveedores ──
    await seccion.getByRole("button", { name: "Agregar proveedores" }).click();
    const alta = page.getByRole("dialog", { name: "Agregar proveedores" });
    await llenarPersonas(alta, [
      { nombre: "Lic. Tomás Surtido Ejemplo", telefono: "9995550171" },
      {
        nombre: "Lic. María José de la Rosa Fernández de Córdoba Villaseñor",
        telefono: "99955501",
      },
      { nombre: "Ing. Lucía Pedido Demo" },
    ]);
    await alta.getByLabel("Empresa").fill("oste");
    await expect(alta.getByRole("option")).toHaveCount(2);
    await aLaVista(alta.getByLabel("Empresa"));
    await foto(page, `${pre}-09-agregar-sugerencias`);
    await alta.getByRole("option").getByRole("button", { name: EMPRESA_LARGA }).click();
    await expect(alta.getByText("Corrige 1 renglón para continuar.")).toBeVisible();
    await aLaVista(alta.getByLabel("Empresa"));
    await foto(page, `${pre}-10-agregar`);
    await alta
      .locator("[data-renglon-persona]")
      .nth(1)
      .getByLabel(/^Teléfono de /)
      .fill("9995550191");
    await aLaVista(alta.getByRole("button", { name: "Pegar una lista de nombres" }));
    await foto(page, `${pre}-11-agregar-abajo`);
    await alta.getByRole("button", { name: "Vista previa (3)" }).click();
    const previa = page.getByRole("dialog", { name: "Revisa antes de enviar" });
    await expect(previa.getByText("+52 999 555 0171")).toBeVisible();
    await foto(page, `${pre}-12-revisar`);
    await previa.getByRole("button", { name: "Agregar y enviar códigos" }).click();
    const resultado = page.getByRole("dialog", { name: "Códigos", exact: true });
    await expect(resultado.getByRole("heading", { name: "3 personas agregadas" })).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, `${pre}-13-resultado`);
    await resultado.getByRole("button", { name: "Listo" }).last().click();

    // ── «Entregar códigos a los N que faltan» ──
    const boton = page.locator("[data-entregar-faltantes]");
    await aLaVista(boton);
    await foto(page, `${pre}-14-contador`);
    await boton.click();
    await expect(page.getByRole("alertdialog")).toContainText("su código anterior deja de servir");
    await foto(page, `${pre}-15-entregar-confirmar`);
    await page.getByRole("alertdialog").getByRole("button", { name: "Entregar" }).click();
    await expect(resultado.getByRole("heading", { name: /códigos? nuevos?$/ })).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, `${pre}-16-entregar-resultado`);
    await resultado.getByRole("button", { name: "Listo" }).last().click();

    // ── Jefatura › Dispositivos: el proveedor con su nombre y «Proveedor · empresa» ──
    const tel = await browser.newContext({
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const t = await tel.newPage();
    const codigo = crearCodigo(saul, "alta");
    await abrirHospital(t, d.hospital);
    await t.getByRole("button", { name: "Tengo un código" }).click();
    await escribirCodigo(t, "Lic. Saúl Implantes Prueba", codigo);
    await t.getByRole("button", { name: "Continuar" }).click();
    await expect(t).toHaveURL(/\/bienvenida$/);
    await escribirPin(t, "482615");
    await expect(t.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
    await escribirPin(t, "482615");
    await t.getByRole("button", { name: "Empezar" }).click();
    await expect(t).toHaveURL(/\/proveedor$/);
    await tel.close();
    await page.goto("/jefatura/dispositivos");
    await expect(page.getByText("Lic. Saúl Implantes Prueba")).toBeVisible();
    await expect(
      page.getByText("Proveedor · Placas y Clavos Ejemplo", { exact: false }),
    ).toBeVisible();
    await foto(page, `${pre}-17-dispositivos`, true);
    await contexto.close();
  });
}
