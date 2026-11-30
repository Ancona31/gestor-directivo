import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import {
  ampliarDispositivos,
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  psql,
} from "./apoyo/supabase";
import { TEMAS_CLARO, type TemaClaro } from "../src/lib/apariencia/apariencia";

/**
 * Tema por persona (f1-tema-usuario): capturas de la app en los cuatro temas junto a la maqueta
 * (docs/maquetas/modo-claro-color.html), lado a lado, y medición de contraste AA sobre los
 * píxeles reales a 40, 100 y 140 %. Solo con CAPTURAS_TEMA=1 y la semilla local
 * (`npm run supabase:semilla`). Todo en Chromium (el WebKit de este contenedor no pinta
 * backdrop-filter); el teléfono es Chromium emulando un iPhone 15.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_TEMA, "Solo con CAPTURAS_TEMA=1 y la semilla");
test.setTimeout(900_000);

const RAIZ = resolve("docs/capturas/f1-tema-usuario");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local
const RESIDENTE = "Residente Prueba Uno";
const FICHA = "Paciente Prueba 02";
const MAQUETA: Record<TemaClaro, string> = { actual: "a", verde: "a", acero: "b", piedra: "c" };

async function contexto(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

function preferir(tema: TemaClaro, intensidad: number, apariencia = "clara") {
  psql(`insert into public.preferencias_apariencia (unidad_id, servicio_id, personal_id, tema_claro, intensidad, apariencia)
        select unidad_id, servicio_id, id, '${tema}', ${intensidad}, '${apariencia}'
          from public.personal where servicio_id = '${SERVICIO}' and nombre_completo = '${RESIDENTE}'
        on conflict (personal_id) do update set tema_claro = excluded.tema_claro,
          intensidad = excluded.intensidad, apariencia = excluded.apariencia`);
}

async function foto(page: Page, carpeta: string, nombre: string) {
  mkdirSync(`${RAIZ}/${carpeta}`, { recursive: true });
  await page.waitForTimeout(700);
  const ruta = `${RAIZ}/${carpeta}/${nombre}.jpg`;
  await page.screenshot({ path: ruta, type: "jpeg", quality: 72 });
  return ruta;
}

function idFicha() {
  return psql(`select e.id from public.estancias e join public.pacientes p on p.id = e.paciente_id
                where p.nombre_completo = '${FICHA}' and e.egreso_en is null limit 1`);
}

async function maqueta(navegador: Browser, ancho: number, tema: TemaClaro, escena: string) {
  const ctx = await navegador.newContext({
    viewport: ancho < 600 ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: ancho < 600 ? 2 : 1,
    colorScheme: "light",
  });
  await ctx.route("http://maqueta.test/**", (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      body:
        '<meta charset="utf-8">' +
        readFileSync(resolve("docs/maquetas/modo-claro-color.html"), "utf8"),
    }),
  );
  await ctx.addInitScript(
    ([d, e]) => {
      localStorage.setItem("mcc-dir", d);
      localStorage.setItem("mcc-escena", e);
    },
    [MAQUETA[tema], escena],
  );
  const m = await ctx.newPage();
  await m.goto("http://maqueta.test/modo-claro-color.html");
  await m.waitForTimeout(400);
  if (tema === "actual") await m.locator("#cmp").click();
  await m.waitForTimeout(400);
  // La escena empieza debajo de la barra pegajosa: se lleva a la vista.
  await m
    .locator(".stick")
    .evaluate((s) => window.scrollTo(0, s.getBoundingClientRect().bottom + window.scrollY - 160));
  return { ctx, m };
}

/** Une dos capturas en una sola (app a la izquierda, maqueta a la derecha). */
async function ladoALado(navegador: Browser, app: string, maq: string, salida: string) {
  const ctx = await navegador.newContext({ viewport: { width: 1600, height: 200 } });
  const p = await ctx.newPage();
  const b64 = (f: string) => `data:image/jpeg;base64,${readFileSync(f).toString("base64")}`;
  await p.setContent(`<body style="margin:0;display:flex;gap:12px;background:#888;align-items:flex-start;font:600 14px system-ui">
    <figure style="margin:0;flex:1"><figcaption style="padding:6px;color:#fff">App</figcaption><img src="${b64(app)}" style="width:100%"></figure>
    <figure style="margin:0;flex:1"><figcaption style="padding:6px;color:#fff">Maqueta</figcaption><img src="${b64(maq)}" style="width:100%"></figure></body>`);
  mkdirSync(`${RAIZ}/lado`, { recursive: true });
  await p.screenshot({
    path: `${RAIZ}/lado/${salida}.jpg`,
    type: "jpeg",
    quality: 70,
    fullPage: true,
  });
  await ctx.close();
}

for (const ancho of [1440, 390] as const) {
  test(`capturas ${ancho}`, async ({ browser }) => {
    ampliarDispositivos(SERVICIO);
    const ficha = idFicha();
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.waitForLoadState("networkidle");
    for (const tema of TEMAS_CLARO) {
      preferir(tema, 100);
      const escenas: [string, string, string][] = [
        ["hoy", "/hoy", ancho < 600 ? "telefono" : "tablero"],
        ["censo", "/censo", ancho < 600 ? "telefono" : "censo"],
        ["ficha", `/censo?paciente=${ficha}`, "embudo"],
      ];
      for (const [n, ruta, escena] of escenas) {
        await page.goto(ruta);
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("data-tema", tema);
        const a = await foto(page, "app", `${ancho}-${tema}-${n}`);
        const { ctx: cm, m } = await maqueta(browser, ancho, tema, escena);
        const b = await foto(m, "maqueta", `${ancho}-${tema}-${n}`);
        await cm.close();
        await ladoALado(browser, a, b, `${ancho}-${tema}-${n}`);
      }
    }
    // La pantalla Tema misma (verde al 100 %).
    preferir("verde", 100);
    await page.goto("/tema");
    await page.waitForLoadState("networkidle");
    await foto(page, "app", `${ancho}-pantalla-tema`);
    await ctx.close();
  });
}

// ── Contraste AA sobre píxeles reales ─────────────────────────────────────────────────────────
interface Muestra {
  texto: string;
  tipo: string;
  lugar: "fondo" | "vidrio" | "tarjeta";
  razon: number;
  minimo: number;
}

/** Recoge los textos visibles, los oculta, toma la captura y mide la peor razón de cada uno. */
async function medir(page: Page): Promise<Muestra[]> {
  const textos = await page.evaluate(() => {
    const hex = (c: string) => c;
    const tokens: Record<string, string> = {};
    const root = getComputedStyle(document.documentElement);
    const sonda = document.createElement("span");
    document.body.appendChild(sonda);
    for (const [n, v] of [
      ["principal", "--color-texto"],
      ["secundario", "--color-texto-secundario"],
      ["terciario", "--color-texto-terciario"],
      ["rojo", "--color-rojo-texto"],
      ["naranja", "--color-naranja-texto"],
      ["verde", "--color-verde-texto"],
      ["acento", "--color-acento"],
      ["seleccion", "--color-acento-seleccion"],
    ]) {
      sonda.style.color = `var(${v})`;
      tokens[getComputedStyle(sonda).color] ??= n;
    }
    // Dentro del vidrio el secundario es otro token.
    const v = document.createElement("span");
    v.className = "vidrio";
    v.style.position = "fixed";
    document.body.appendChild(v);
    const sv = document.createElement("span");
    sv.style.color = "var(--color-texto-secundario)";
    v.appendChild(sv);
    tokens[getComputedStyle(sv).color] ??= "secundario";
    v.remove();
    sonda.remove();
    void root;
    void hex;

    const fuera: {
      texto: string;
      tipo: string;
      lugar: string;
      color: string;
      rects: number[][];
      grande: boolean;
    }[] = [];
    const caminante = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (caminante.nextNode()) {
      const nodo = caminante.currentNode as Text;
      const t = nodo.textContent?.trim();
      const el = nodo.parentElement;
      if (!t || !el || el.closest("[aria-hidden='true'], svg, script, style, .muestra-tema"))
        continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || Number(cs.opacity) < 0.99) continue;
      const tipo = tokens[cs.color];
      if (!tipo) continue;
      const r = document.createRange();
      r.selectNodeContents(nodo);
      // Recorte visible: el propio elemento y todo ancestro que recorta (texto truncado con
      // puntos suspensivos, columnas fijas, contenedores con desplazamiento).
      let [cx0, cy0, cx1, cy1] = [0, 0, innerWidth, innerHeight];
      for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
        const ca = getComputedStyle(a);
        if (a === el || ca.overflowX !== "visible" || ca.overflowY !== "visible") {
          const b = a.getBoundingClientRect();
          [cx0, cy0, cx1, cy1] = [
            Math.max(cx0, b.left),
            Math.max(cy0, b.top),
            Math.min(cx1, b.right),
            Math.min(cy1, b.bottom),
          ];
        }
      }
      const rects = [...r.getClientRects()]
        .map((x) => {
          const x0 = Math.max(x.left, cx0);
          const y0 = Math.max(x.top, cy0);
          return [x0, y0, Math.min(x.right, cx1) - x0, Math.min(x.bottom, cy1) - y0];
        })
        .filter(([, , w, h]) => w > 2 && h > 4)
        // Lo que tapa una capa encima (barra fija, encabezado pegajoso) no es de este texto.
        .filter(([x, y, w, h]) => {
          const arriba = document.elementFromPoint(x + w / 2, y + h / 2);
          return !!arriba && (arriba === el || el.contains(arriba) || arriba.contains(el));
        });
      if (!rects.length) continue;
      const lugar = el.closest(
        ".vidrio, .encabezado-vidrio, .material-barra, .borde-desplazamiento",
      )
        ? "vidrio"
        : el.closest(".bg-superficie, .rounded-grupo, td, [class*='bg-superficie']")
          ? "tarjeta"
          : "fondo";
      const tam = parseFloat(cs.fontSize);
      const peso = Number(cs.fontWeight);
      fuera.push({
        texto: t.slice(0, 40),
        tipo,
        lugar,
        color: cs.color,
        rects,
        grande: tam >= 24 || (tam >= 18.66 && peso >= 700),
      });
    }
    const estilo = document.createElement("style");
    estilo.id = "ocultar-texto";
    estilo.textContent =
      "*{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}";
    document.head.appendChild(estilo);
    return fuera;
  });
  await page.waitForTimeout(150);
  const png = (await page.screenshot({ type: "png" })).toString("base64");
  const dpr = await page.evaluate(() => devicePixelRatio);
  const res = await page.evaluate(
    async ({ png, textos, dpr }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const lin = (x: number) => {
        const s = x / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      const lum = (r: number, v: number, a: number) =>
        0.2126 * lin(r) + 0.7152 * lin(v) + 0.0722 * lin(a);
      const sonda = document.createElement("canvas").getContext("2d")!;
      return textos.map((t) => {
        sonda.clearRect(0, 0, 1, 1);
        sonda.fillStyle = "#000";
        sonda.fillStyle = t.color;
        // Color del texto con su alfa.
        const srgb = t.color.startsWith("color(srgb");
        const m = t.color
          .replace("color(srgb", "")
          .match(/[\d.]+/g)!
          .map(Number)
          .map((x, i) => (srgb && i < 3 ? x * 255 : x));
        const alfa = m.length > 3 ? m[3] : 1;
        let peor = 99;
        for (const [x, y, w, h] of t.rects) {
          const d = g.getImageData(
            Math.round(x * dpr),
            Math.round(y * dpr),
            Math.max(1, Math.round(w * dpr)),
            Math.max(1, Math.round(h * dpr)),
          ).data;
          for (let i = 0; i < d.length; i += 4) {
            const f = [d[i], d[i + 1], d[i + 2]];
            const tc = [0, 1, 2].map((k) => m[k] * alfa + f[k] * (1 - alfa));
            const l1 = lum(tc[0], tc[1], tc[2]);
            const l2 = lum(f[0], f[1], f[2]);
            const r = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            if (r < peor) peor = r;
          }
        }
        return {
          texto: t.texto,
          tipo: t.tipo,
          lugar: t.lugar,
          razon: Math.round(peor * 100) / 100,
          minimo: t.grande ? 3 : 4.5,
        };
      });
    },
    { png, textos, dpr },
  );
  await page.evaluate(() => document.getElementById("ocultar-texto")?.remove());
  return res as Muestra[];
}

test("contraste AA en los cuatro temas a 40, 100 y 140 %", async ({ browser }) => {
  ampliarDispositivos(SERVICIO);
  const ficha = idFicha();
  const resultados: Record<
    string,
    Record<string, { min: number; texto: string; falla: number }>
  > = {};
  const fallas: string[] = [];
  for (const ancho of [1440, 390] as const) {
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.waitForLoadState("networkidle");
    for (const tema of TEMAS_CLARO) {
      for (const k of [40, 100, 140]) {
        preferir(tema, k);
        const clave = `${tema} ${k}`;
        for (const ruta of ["/hoy", "/censo", `/censo?paciente=${ficha}`]) {
          await page.goto(ruta);
          await page.waitForLoadState("networkidle");
          await page.waitForTimeout(500);
          for (const mu of await medir(page)) {
            const cat = `${mu.tipo} sobre ${mu.lugar}`;
            resultados[cat] ??= {};
            const r = (resultados[cat][clave] ??= { min: 99, texto: "", falla: 0 });
            if (mu.razon < r.min) {
              r.min = mu.razon;
              r.texto = mu.texto;
            }
            if (mu.razon < mu.minimo) {
              r.falla++;
              fallas.push(
                `${ancho} ${clave} ${ruta.split("?")[0]} · ${cat} · ${mu.razon} < ${mu.minimo} · «${mu.texto}»`,
              );
            }
          }
        }
      }
    }
    await ctx.close();
  }
  mkdirSync(RAIZ, { recursive: true });
  writeFileSync(`${RAIZ}/contraste.json`, JSON.stringify({ resultados, fallas }, null, 2));
});

test("el oscuro no cambia con el tema", async ({ browser }) => {
  ampliarDispositivos(SERVICIO);
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await page.waitForLoadState("networkidle");
  const fotos: Buffer[] = [];
  for (const tema of ["actual", "verde"] as const) {
    preferir(tema, 140, "automatica");
    await page.goto("/hoy");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("html")).toHaveAttribute("data-tema", tema);
    await page.waitForTimeout(700);
    await foto(page, "app", `1440-oscuro-${tema}-hoy`);
    // Barra lateral y lienzo (sin la hora, que cambia de un minuto a otro).
    fotos.push(await page.screenshot({ clip: { x: 0, y: 0, width: 260, height: 900 } }));
  }
  expect(fotos[0].equals(fotos[1])).toBe(true);
  await ctx.close();
});
