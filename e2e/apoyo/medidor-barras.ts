import { expect, type Page } from "@playwright/test";

/**
 * Mide cuadro a cuadro la barra de módulos (píldora en el teléfono, barra superior desde 768 px) y la
 * lateral, desde antes de que la página pinte: dónde están, si faltan y si viajan con la pantalla
 * (en una transición, sin capa propia se animan pegadas a ella).
 */
export interface Cuadro {
  t: number;
  ruta: string;
  ancho: number;
  /** «superior», «pildora» y «lateral» con su lugar; sin la clave, no se ve. */
  cajas: Record<string, [x: number, y: number, ancho: number, alto: number]>;
  /** Barras a la vista sin capa propia en la transición en curso. */
  viajan: string[];
  /** Lo que se lee en la lateral. */
  texto: string;
  /** Módulos cerrados que muestra la lateral. */
  cerrados: string;
}

export async function ponerMedidor(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __cuadros: unknown[] };
    w.__cuadros = [];
    const BARRAS: Record<string, [string, string]> = {
      superior: ["[data-barra-superior]", "barra-modulos"],
      pildora: ["[data-pildora-bloque]", "barra-modulos"],
      lateral: ["nav[data-barra-lateral]", "barra-lateral"],
    };
    const cuadro = () => {
      const raiz = document.documentElement;
      const cajas: Record<string, number[]> = {};
      const viajan: string[] = [];
      let texto = "";
      let cerrados = "";
      if (raiz) {
        let enTransicion = false;
        try {
          enTransicion = raiz.matches(":active-view-transition");
        } catch {
          // Navegador sin transiciones de vista.
        }
        for (const [k, [sel, nombre]] of Object.entries(BARRAS)) {
          const el = [...document.querySelectorAll<HTMLElement>(sel)].find(
            (e) => e.getClientRects().length > 0,
          );
          if (!el) continue;
          const r = el.getBoundingClientRect();
          cajas[k] = [r.x, r.y, r.width, r.height];
          if (k === "lateral") {
            texto = el.textContent ?? "";
            cerrados = [...el.querySelectorAll<HTMLElement>("[data-modulo][data-cerrado]")]
              .map((m) => m.dataset.modulo)
              .join(" ");
          }
          if (enTransicion && getComputedStyle(el).viewTransitionName !== nombre) viajan.push(k);
        }
      }
      w.__cuadros.push({
        t: performance.now(),
        ruta: location.pathname,
        ancho: innerWidth,
        cajas,
        viajan,
        texto,
        cerrados,
      });
      requestAnimationFrame(cuadro);
    };
    requestAnimationFrame(cuadro);
  });
}

/** Lo medido desde la última vez. */
export async function cuadros(page: Page): Promise<Cuadro[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __cuadros: Cuadro[] };
    return w.__cuadros.splice(0);
  }) as Promise<Cuadro[]>;
}

/**
 * En todos los cuadros con el mismo ancho, la barra está, en el mismo lugar y del mismo tamaño
 * (±0.5 px), y no viaja con la pantalla. Devuelve su caja en cada ancho.
 */
export function quieta(medidos: Cuadro[], barra: string, cuando: string) {
  expect(medidos.length, `${cuando}: hay cuadros medidos`).toBeGreaterThan(3);
  const porAncho = new Map<number, number[]>();
  const fallas: string[] = [];
  for (const c of medidos) {
    const caja = c.cajas[barra];
    const donde = `${cuando} · ${c.ruta} · ${c.ancho} px · ${Math.round(c.t)} ms`;
    if (!caja) {
      fallas.push(`${donde}: no está`);
      continue;
    }
    if (c.viajan.includes(barra)) fallas.push(`${donde}: viaja con la pantalla`);
    const ref = porAncho.get(c.ancho) ?? caja;
    porAncho.set(c.ancho, ref);
    if (caja.some((v, i) => Math.abs(v - ref[i]) > 0.5))
      fallas.push(
        `${donde}: ${caja.map((v) => v.toFixed(1))} en vez de ${ref.map((v) => v.toFixed(1))}`,
      );
  }
  expect(fallas.slice(0, 8)).toEqual([]);
  return porAncho;
}
