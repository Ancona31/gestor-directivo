import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  abrirHospital,
  crearCodigo,
  escribirCodigo,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarServicio,
} from "./apoyo/supabase";

// El proveedor de material (Acceso 0818–0819; plan técnico §9.2). Lo da de alta la jefatura (aquí
// se siembra como lo deja app.fn_alta_proveedores_en_bloque: su fila, su empresa y su código de
// alta); entra por la dirección de su hospital con su nombre y su código, crea su PIN, aterriza en
// /proveedor y cualquier pantalla de Piso o de la colegiada lo regresa ahí. Sin foto y sin la
// computadora del piso. Y la regla de colisiones del jefe: /proveedor y la bienvenida a 360 y 390
// px, claro y oscuro, sin textos encimados, recortados ni partidos a media palabra. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

/** Carpeta de las capturas de la revisión (fuera del repo; CAPTURAS_PROVEEDOR la cambia). */
const CAPTURAS =
  process.env.CAPTURAS_PROVEEDOR ?? join(process.env.TMPDIR ?? "/tmp", "capturas-proveedor");

function uuid(valor: string): string {
  if (!/^[0-9a-f-]{36}$/.test(valor)) throw new Error("id inválido");
  return valor;
}

/** Un proveedor del servicio, como lo deja el alta de la jefatura (sin teléfono). */
function sembrarProveedor(servicioId: string, nombre: string, empresa: string): string {
  const id = psql(`insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                   select unidad_id, id, 'proveedor', '${nombre.replace(/'/g, "''")}'
                     from public.servicios where id = '${uuid(servicioId)}'
                   returning id`);
  psql(`insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre,
                                                 referencia_externa)
        select p.id, p.unidad_id, p.servicio_id, '${empresa.replace(/'/g, "''")}', gen_random_uuid()
          from public.personal p where p.id = '${uuid(id)}'`);
  return id;
}

/**
 * Regla de colisiones: ningún texto visible se sale de su caja (recorte), se parte a media palabra
 * en dos renglones ni se encima con otro. Devuelve lo que falle.
 */
async function colisiones(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const fallas: string[] = [];
    const visibles = [...document.querySelectorAll<HTMLElement>("main *")].filter((el) => {
      const r = el.getBoundingClientRect();
      const e = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && e.visibility !== "hidden" && e.display !== "none";
    });
    // Recorte: el texto pide más ancho que su caja y la caja lo oculta.
    for (const el of visibles) {
      const tieneTexto = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
      );
      if (!tieneTexto || el.closest(".sr-only, [aria-hidden='true']")) continue;
      const e = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && e.overflowX !== "visible")
        fallas.push(`recortado: «${el.textContent?.trim().slice(0, 40)}»`);
      if (e.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
        fallas.push(`con puntos suspensivos: «${el.textContent?.trim().slice(0, 40)}»`);
    }
    // Palabras partidas en dos renglones y cajas de texto encimadas.
    const cajas: { texto: string; r: DOMRect }[] = [];
    const recorrido = document.createTreeWalker(
      document.querySelector("main")!,
      NodeFilter.SHOW_TEXT,
    );
    for (let n = recorrido.nextNode(); n; n = recorrido.nextNode()) {
      const texto = n.textContent ?? "";
      const padre = n.parentElement;
      if (!texto.trim() || !padre || padre.closest("[aria-hidden='true'], .sr-only")) continue;
      for (const m of texto.matchAll(/\S+/g)) {
        const rango = document.createRange();
        rango.setStart(n, m.index);
        rango.setEnd(n, m.index + m[0].length);
        const rects = [...rango.getClientRects()].filter((r) => r.width > 0);
        if (rects.length > 1) fallas.push(`palabra partida: «${m[0]}»`);
        if (rects[0]) cajas.push({ texto: m[0], r: rects[0] });
      }
    }
    for (let i = 0; i < cajas.length; i++)
      for (let j = i + 1; j < cajas.length; j++) {
        const a = cajas[i].r;
        const b = cajas[j].r;
        const ancho = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const alto = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ancho > 1 && alto > 2)
          fallas.push(`encimados: «${cajas[i].texto}» y «${cajas[j].texto}»`);
      }
    // Nada se sale de la pantalla a lo ancho.
    if (document.documentElement.scrollWidth > window.innerWidth + 1)
      fallas.push(`la página se sale a lo ancho (${document.documentElement.scrollWidth}px)`);
    return fallas;
  });
}

/** Mira la pantalla en 360 y 390 px, clara y oscura: sin colisiones; guarda las capturas. */
async function revisarAnchos(navegador: Browser, page: Page, nombre: string, listo: string) {
  mkdirSync(CAPTURAS, { recursive: true });
  const cookies = await page.context().cookies();
  for (const esquema of ["light", "dark"] as const)
    for (const ancho of [360, 390]) {
      const contexto = await navegador.newContext({
        viewport: { width: ancho, height: 780 },
        deviceScaleFactor: 2,
        colorScheme: esquema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      await contexto.addCookies(cookies);
      const p = await contexto.newPage();
      await p.goto(page.url());
      await expect(p.getByText(listo, { exact: true }).first()).toBeVisible();
      await p.evaluate(() => document.fonts.ready);
      // La entrada de la pantalla (deslizar y aparecer) ya terminó: se mira como queda.
      await p.waitForFunction(() =>
        document.getAnimations().every((x) => x.playState !== "running"),
      );
      await p.screenshot({
        path: join(CAPTURAS, `${nombre}-${ancho}-${esquema}.png`),
        fullPage: true,
      });
      expect(await colisiones(p), `${nombre} a ${ancho} px (${esquema})`).toEqual([]);
      await contexto.close();
    }
}

test("el proveedor entra con nombre, código y PIN, y solo ve /proveedor", async ({ browser }) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const sufijo = randomBytes(2).toString("hex");
  const nombre = `Pedro Proveedor ${sufijo}`;
  const empresa = "Implantes Ficticios del Sureste";
  const persona = sembrarProveedor(s.servicioId, nombre, empresa);
  const codigo = crearCodigo(persona, "alta");

  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const tel = await contexto.newPage();

  // Dirección del hospital → «Tengo un código» → «Hola» → su PIN → /proveedor.
  await abrirHospital(tel, hospital);
  await tel.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(tel, nombre, codigo);
  await expect(tel.getByRole("heading", { name: `Hola, ${nombre}` })).toBeVisible();
  await tel.getByRole("button", { name: "Continuar" }).click();
  await expect(tel).toHaveURL(/\/bienvenida$/);
  // Su PIN no es «también para la computadora del piso»: el proveedor no usa Piso.
  await expect(
    tel.getByText("6 números. Con él entras en un equipo nuevo.", { exact: true }),
  ).toBeVisible();
  await expect(tel.getByText(/computadora del piso/)).toHaveCount(0);
  await revisarAnchos(browser, tel, "bienvenida", "PIN nuevo");
  await expect(tel.getByText("PIN nuevo", { exact: true })).toBeVisible();
  await escribirPin(tel, "482615");
  await expect(tel.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(tel, "482615");
  // Sin autenticador en este navegador: sin el paso de la huella; nunca el de la foto.
  await expect(tel.getByRole("heading", { name: /^Listo, / })).toBeVisible();
  await expect(tel.getByText(/foto/i)).toHaveCount(0);
  await tel.getByRole("button", { name: "Empezar" }).click();
  await expect(tel).toHaveURL(/\/proveedor$/);
  // Su empresa y su nombre; mientras la jefatura no ligue la cuenta con la empresa de Material, lo dice.
  await expect(tel.getByRole("heading", { name: empresa })).toBeVisible();
  await expect(tel.getByText(`${nombre} · Proveedor de material`)).toBeVisible();
  await expect(tel.getByText("Falta ligar tu cuenta", { exact: true })).toBeVisible();
  expect(
    psql(`select ambito from public.sesiones_dispositivo
           where personal_declarado_id = '${persona}' and revocada_en is null`),
  ).toBe("proveedor");
  await revisarAnchos(browser, tel, "proveedor", "Falta ligar tu cuenta");

  // Piso y la colegiada lo regresan a /proveedor; la jefatura no lo deja pasar.
  for (const ruta of ["/hoy", "/censo", "/colegiada", "/tema", "/inicio", "/"]) {
    await tel.goto(ruta);
    await expect(tel, ruta).toHaveURL(/\/proveedor$/);
  }
  await tel.goto("/jefatura");
  await expect(tel).not.toHaveURL(/\/jefatura/);
  // Al volver a la dirección del hospital, este teléfono sigue a su pantalla.
  await tel.goto(`/h/${hospital}`);
  await expect(tel).toHaveURL(/\/proveedor$/);

  // «Mi cuenta» (antes «Mi acceso»; entrega 2A de la Configuración, la misma pantalla /mi-acceso):
  // su PIN y sus equipos, sin foto ni tema; «‹» vuelve a /proveedor.
  await tel.getByRole("link", { name: /Mi cuenta/ }).click();
  await expect(tel).toHaveURL(/\/mi-acceso$/);
  await expect(tel.getByRole("heading", { name: "Mi cuenta" })).toBeVisible();
  await expect(tel.getByText(`Proveedor · ${empresa}`).filter({ visible: true })).toHaveCount(1);
  await expect(tel.getByText("Tema", { exact: true })).toHaveCount(0);
  await expect(tel.getByText(/Agregar foto|Cambiar foto/)).toHaveCount(0);
  await tel.getByRole("link", { name: /Inicio/ }).click();
  await expect(tel).toHaveURL(/\/proveedor$/);
  await contexto.close();
});

test("nadie que no sea proveedor abre /proveedor", async ({ browser }) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  // Sin sesión: fuera.
  const anonimo = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const a = await anonimo.newPage();
  await a.goto("/proveedor");
  await expect(a).toHaveURL(/\/sin-acceso$/);
  await anonimo.close();
  // La residente con su teléfono: a su pantalla de Piso.
  const persona = psql(`select id from public.personal
                         where servicio_id = '${uuid(s.servicioId)}' and nombre_completo = '${s.residente}'`);
  const codigo = crearCodigo(persona, "alta");
  const contexto = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const tel = await contexto.newPage();
  await abrirHospital(tel, hospital);
  await tel.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(tel, s.residente, codigo);
  await tel.getByRole("button", { name: "Continuar" }).click();
  await expect(tel).toHaveURL(/\/bienvenida$/);
  await tel.goto("/proveedor");
  await expect(tel).not.toHaveURL(/\/proveedor$/);
  await contexto.close();
});
