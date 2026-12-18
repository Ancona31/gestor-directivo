import { describe, expect, it } from "vitest";
import {
  CUADRILATERO_COMPLETO,
  MARGEN_SIN_DETECCION,
  aplicarHomografia,
  areaPoligono,
  cuadrilateroMaximo,
  detectarHoja,
  enderezar,
  envolventeConvexa,
  esConvexo,
  cuadrilateroDeMarco,
  escalaDeFuente,
  esMarcoCompleto,
  estirarMarco,
  grisDeRgba,
  homografia,
  marcoCompleto,
  marcoConMargen,
  marcoConTecla,
  marcoCuadrado,
  moverEsquina,
  moverMarco,
  recorteRecto,
  zonaDelMarco,
  type Marco,
  ordenarEsquinas,
  tamanoEnderezado,
  umbralOtsu,
  type Cuadrilatero,
  type ImagenGris,
  type ImagenRgba,
  type Punto,
} from "./recorte";

// Imágenes sintéticas: una "hoja" clara en perspectiva sobre un fondo oscuro, con renglones de
// "texto" oscuro dentro y grano. Nunca fotos reales.

/** Generador determinista (para el grano). */
function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function dentro(q: readonly Punto[], x: number, y: number) {
  let signo = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    const s = Math.sign(c);
    if (s === 0) continue;
    if (signo === 0) signo = s;
    else if (s !== signo) return false;
  }
  return true;
}

/** Hoja (px) en un fondo; `texto` dibuja renglones oscuros dentro (en coordenadas de la hoja). */
function escena(
  ancho: number,
  alto: number,
  hoja: Cuadrilatero,
  {
    fondo = 45,
    papel = 225,
    grano = 12,
    texto = true,
    semilla = 1,
  }: { fondo?: number; papel?: number; grano?: number; texto?: boolean; semilla?: number } = {},
): ImagenGris {
  const r = azar(semilla);
  const datos = new Uint8Array(ancho * alto);
  // Para los renglones: de la imagen a la hoja (0–1).
  const H = homografia(hoja, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ]);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      let v = fondo;
      if (dentro(hoja, x + 0.5, y + 0.5)) {
        v = papel;
        if (texto) {
          const u = aplicarHomografia(H, { x: x + 0.5, y: y + 0.5 });
          const renglon = Math.floor(u.y * 30);
          if (u.x > 0.1 && u.x < 0.85 && u.y > 0.08 && u.y < 0.9 && renglon % 2 === 0) v = 60;
        }
      }
      v += (r() - 0.5) * 2 * grano;
      datos[y * ancho + x] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  return { ancho, alto, datos };
}

const px = (q: Cuadrilatero, w: number, h: number) =>
  q.map((p) => ({ x: p.x * w, y: p.y * h })) as unknown as Cuadrilatero;

function errorMaximo(a: Cuadrilatero, b: Cuadrilatero) {
  return Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
}

describe("homografía", () => {
  it("lleva las cuatro esquinas exactas y es invertible", () => {
    const desde = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 140 },
      { x: 0, y: 140 },
    ];
    const hacia = [
      { x: 31, y: 22 },
      { x: 270, y: 40 },
      { x: 300, y: 390 },
      { x: 12, y: 360 },
    ];
    const H = homografia(desde, hacia);
    for (let i = 0; i < 4; i++) {
      const p = aplicarHomografia(H, desde[i]);
      expect(p.x).toBeCloseTo(hacia[i].x, 6);
      expect(p.y).toBeCloseTo(hacia[i].y, 6);
    }
    const inversa = homografia(hacia, desde);
    const ida = aplicarHomografia(H, { x: 37, y: 91 });
    const vuelta = aplicarHomografia(inversa, ida);
    expect(vuelta.x).toBeCloseTo(37, 6);
    expect(vuelta.y).toBeCloseTo(91, 6);
  });

  it("falla con tres esquinas alineadas", () => {
    expect(() =>
      homografia(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
          { x: 0, y: 1 },
        ],
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
      ),
    ).toThrow();
  });
});

describe("geometría", () => {
  it("ordena las esquinas en cualquier orden de entrada", () => {
    const q = ordenarEsquinas([
      { x: 0.9, y: 0.95 },
      { x: 0.1, y: 0.1 },
      { x: 0.05, y: 0.9 },
      { x: 0.85, y: 0.12 },
    ]);
    expect(q).toEqual([
      { x: 0.1, y: 0.1 },
      { x: 0.85, y: 0.12 },
      { x: 0.9, y: 0.95 },
      { x: 0.05, y: 0.9 },
    ]);
  });

  it("convexidad y esquinas que no se cruzan al arrastrar", () => {
    expect(esConvexo(CUADRILATERO_COMPLETO)).toBe(true);
    const cruzado = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    expect(esConvexo(cruzado)).toBe(false);
    const q = moverEsquina(CUADRILATERO_COMPLETO, 0, { x: 1.2, y: 0.95 });
    // Llevar la superior izquierda más allá de la inferior derecha cruzaría: no se mueve.
    expect(q).toBe(CUADRILATERO_COMPLETO);
    const ok = moverEsquina(CUADRILATERO_COMPLETO, 0, { x: -0.3, y: 0.2 });
    expect(ok[0]).toEqual({ x: 0, y: 0.2 });
  });

  it("cuadrilátero máximo de una envolvente con esquinas recortadas", () => {
    const env = envolventeConvexa([
      { x: 0, y: 2 },
      { x: 2, y: 0 },
      { x: 98, y: 0 },
      { x: 100, y: 2 },
      { x: 100, y: 138 },
      { x: 98, y: 140 },
      { x: 2, y: 140 },
      { x: 0, y: 138 },
      { x: 50, y: 70 },
    ]);
    const q = cuadrilateroMaximo(env)!;
    expect(areaPoligono(q)).toBeGreaterThan(100 * 140 * 0.95);
  });

  it("tamaño enderezado y escala de la fuente (no se lee la foto entera de 12 MP)", () => {
    const t = tamanoEnderezado(
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1400 },
        { x: 0, y: 1400 },
      ],
      2000,
    );
    expect(t).toEqual({ ancho: 1000, alto: 1400 });
    const r = tamanoEnderezado(
      [
        { x: 0, y: 0 },
        { x: 3000, y: 0 },
        { x: 3000, y: 4000 },
        { x: 0, y: 4000 },
      ],
      2000,
    );
    expect(r).toEqual({ ancho: 1500, alto: 2000 });
    const e = escalaDeFuente({ ancho: 3024, alto: 4032 }, CUADRILATERO_COMPLETO, 2000);
    expect(4032 * e).toBeLessThanOrEqual(2500 + 1);
    expect(escalaDeFuente({ ancho: 800, alto: 600 }, CUADRILATERO_COMPLETO, 2000)).toBe(1);
  });
});

describe("detección de la hoja", () => {
  const W = 240;
  const Hh = 320;

  it("hoja clara en perspectiva sobre fondo oscuro: esquinas a menos de 2 % y confiable", () => {
    const verdad: Cuadrilatero = [
      { x: 0.18, y: 0.12 },
      { x: 0.86, y: 0.17 },
      { x: 0.92, y: 0.88 },
      { x: 0.1, y: 0.82 },
    ];
    const d = detectarHoja(escena(W, Hh, px(verdad, W, Hh)));
    expect(d.motivo).toBeNull();
    expect(d.confiable).toBe(true);
    expect(errorMaximo(d.esquinas, verdad)).toBeLessThan(0.02);
  });

  it("hoja girada casi 30° y de menor tamaño", () => {
    const c = { x: 0.5, y: 0.5 };
    const a = (28 * Math.PI) / 180;
    const rot = (p: Punto): Punto => ({
      x: c.x + ((p.x - c.x) * Math.cos(a) - (p.y - c.y) * Math.sin(a) * (Hh / W)),
      y: c.y + ((p.x - c.x) * Math.sin(a) * (W / Hh) + (p.y - c.y) * Math.cos(a)),
    });
    const verdad = ordenarEsquinas(
      [
        { x: 0.3, y: 0.3 },
        { x: 0.7, y: 0.3 },
        { x: 0.7, y: 0.7 },
        { x: 0.3, y: 0.7 },
      ].map(rot),
    );
    const d = detectarHoja(escena(W, Hh, px(verdad, W, Hh), { semilla: 7 }));
    expect(d.confiable).toBe(true);
    expect(errorMaximo(d.esquinas, verdad)).toBeLessThan(0.025);
  });

  it("placa oscura sobre pantalla clara (polaridad contraria)", () => {
    const verdad: Cuadrilatero = [
      { x: 0.2, y: 0.15 },
      { x: 0.8, y: 0.15 },
      { x: 0.84, y: 0.85 },
      { x: 0.16, y: 0.85 },
    ];
    const d = detectarHoja(
      escena(W, Hh, px(verdad, W, Hh), { fondo: 230, papel: 50, texto: false, semilla: 3 }),
    );
    expect(d.confiable).toBe(true);
    expect(errorMaximo(d.esquinas, verdad)).toBeLessThan(0.02);
  });

  it("sin hoja (foto pareja): no es confiable y arranca en el margen", () => {
    const d = detectarHoja(
      escena(W, Hh, px(CUADRILATERO_COMPLETO, W, Hh), { fondo: 120, papel: 122, texto: false }),
    );
    expect(d.confiable).toBe(false);
    expect(d.esquinas[0]).toEqual({ x: MARGEN_SIN_DETECCION, y: MARGEN_SIN_DETECCION });
  });

  it("hoja que llena toda la foto: no es confiable (no hay borde que encontrar)", () => {
    const d = detectarHoja(
      escena(W, Hh, [
        { x: -5, y: -5 },
        { x: W + 5, y: -5 },
        { x: W + 5, y: Hh + 5 },
        { x: -5, y: Hh + 5 },
      ]),
    );
    expect(d.confiable).toBe(false);
  });

  it("poco contraste (hoja blanca sobre mesa blanca): no es confiable", () => {
    const verdad: Cuadrilatero = [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.8, y: 0.8 },
      { x: 0.2, y: 0.8 },
    ];
    const d = detectarHoja(
      escena(W, Hh, px(verdad, W, Hh), { fondo: 205, papel: 222, texto: false, grano: 14 }),
    );
    expect(d.confiable).toBe(false);
  });

  it("figura que no es hoja (un disco): no es confiable", () => {
    const datos = new Uint8Array(W * Hh).fill(40);
    for (let y = 0; y < Hh; y++)
      for (let x = 0; x < W; x++)
        if (Math.hypot(x - W / 2, y - Hh / 2) < 90) datos[y * W + x] = 220;
    const d = detectarHoja({ ancho: W, alto: Hh, datos });
    expect(d.confiable).toBe(false);
  });

  it("Otsu separa dos tonos", () => {
    const datos = new Uint8Array(1000);
    datos.fill(40, 0, 600);
    datos.fill(210, 600);
    const t = umbralOtsu(datos);
    expect(t).toBeGreaterThanOrEqual(40);
    expect(t).toBeLessThan(210);
  });
});

describe("enderezar", () => {
  /** Foto RGBA: fondo oscuro con una hoja en perspectiva que lleva una cuadrícula 4×4 de colores. */
  function fotoConCuadricula(W: number, Hh: number, hoja: Cuadrilatero): ImagenRgba {
    const datos = new Uint8ClampedArray(W * Hh * 4);
    const H = homografia(hoja, [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ]);
    for (let y = 0; y < Hh; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4;
        let c = [20, 20, 30];
        if (dentro(hoja, x + 0.5, y + 0.5)) {
          const u = aplicarHomografia(H, { x: x + 0.5, y: y + 0.5 });
          const i = Math.min(3, Math.floor(u.x * 4));
          const j = Math.min(3, Math.floor(u.y * 4));
          c = [60 + i * 60, 60 + j * 60, (i + j) % 2 ? 230 : 120];
        }
        datos[k] = c[0];
        datos[k + 1] = c[1];
        datos[k + 2] = c[2];
        datos[k + 3] = 255;
      }
    }
    return { ancho: W, alto: Hh, datos };
  }

  it("cada celda de la hoja cae en su lugar y no queda nada del fondo", () => {
    const W = 400;
    const Hh = 300;
    const hoja: Cuadrilatero = [
      { x: 70, y: 40 },
      { x: 330, y: 60 },
      { x: 360, y: 270 },
      { x: 40, y: 250 },
    ];
    const foto = fotoConCuadricula(W, Hh, hoja);
    const salida = enderezar(foto, hoja, 200, 200);
    expect(salida.ancho).toBe(200);
    expect(salida.datos.length).toBe(200 * 200 * 4);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const x = Math.round((i + 0.5) * 50);
        const y = Math.round((j + 0.5) * 50);
        const k = (y * 200 + x) * 4;
        expect(Math.abs(salida.datos[k] - (60 + i * 60))).toBeLessThan(4);
        expect(Math.abs(salida.datos[k + 1] - (60 + j * 60))).toBeLessThan(4);
      }
    }
    // Bordes de la salida: todo es hoja (ningún píxel del fondo, que es casi negro).
    for (let x = 1; x < 199; x += 3) {
      for (const y of [1, 198]) {
        const k = (y * 200 + x) * 4;
        expect(salida.datos[k]).toBeGreaterThan(50);
      }
    }
  });

  it("de punta a punta: detectar en la versión reducida y enderezar la foto grande", () => {
    const W = 960;
    const Hh = 1280;
    const verdad: Cuadrilatero = [
      { x: 0.16, y: 0.1 },
      { x: 0.84, y: 0.16 },
      { x: 0.9, y: 0.9 },
      { x: 0.08, y: 0.84 },
    ];
    const foto = fotoConCuadricula(W, Hh, px(verdad, W, Hh));
    // Versión reducida a 240 × 320 (muestreo por promedio, como drawImage).
    const w = 240;
    const h = 320;
    const reducida = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let c = 0; c < 4; c++) {
          let s = 0;
          for (let dy = 0; dy < 4; dy++)
            for (let dx = 0; dx < 4; dx++) s += foto.datos[((y * 4 + dy) * W + x * 4 + dx) * 4 + c];
          reducida[(y * w + x) * 4 + c] = s / 16;
        }
    const d = detectarHoja(grisDeRgba(reducida, w, h));
    expect(d.confiable).toBe(true);
    const esquinas = px(d.esquinas, W, Hh);
    const t = tamanoEnderezado(esquinas, 600);
    const salida = enderezar(foto, esquinas, t.ancho, t.alto);
    // La salida es solo documento: ningún borde tiene el fondo (20, 20, 30).
    let fondo = 0;
    for (let x = 0; x < t.ancho; x++) {
      for (const y of [2, t.alto - 3]) {
        const k = (y * t.ancho + x) * 4;
        if (salida.datos[k] < 40 && salida.datos[k + 1] < 40) fondo++;
      }
    }
    expect(fondo).toBe(0);
  });
});

describe("marco recto", () => {
  const foto = { ancho: 3000, alto: 4000 };
  const cerca = (a: Marco, b: Marco) => {
    for (const k of ["x", "y", "ancho", "alto"] as const) expect(a[k]).toBeCloseTo(b[k], 6);
  };

  it("arranca con el margen de hoy y «toda la foto» lo cubre entero", () => {
    cerca(marcoConMargen(foto), {
      x: 3000 * MARGEN_SIN_DETECCION,
      y: 4000 * MARGEN_SIN_DETECCION,
      ancho: 3000 * (1 - 2 * MARGEN_SIN_DETECCION),
      alto: 4000 * (1 - 2 * MARGEN_SIN_DETECCION),
    });
    expect(esMarcoCompleto(marcoConMargen(foto), foto)).toBe(false);
    expect(esMarcoCompleto(marcoCompleto(foto), foto)).toBe(true);
    expect(cuadrilateroDeMarco(marcoCompleto(foto), foto)).toEqual(CUADRILATERO_COMPLETO);
  });

  it("mover: sigue al dedo y se detiene en la orilla sin cambiar de tamaño", () => {
    const m = { x: 500, y: 600, ancho: 1000, alto: 1200 };
    cerca(moverMarco(m, 100, -50, foto), { x: 600, y: 550, ancho: 1000, alto: 1200 });
    cerca(moverMarco(m, -9999, 9999, foto), { x: 0, y: 2800, ancho: 1000, alto: 1200 });
  });

  it("estirar libre desde un borde y una esquina: lo opuesto queda fijo, con mínimo y sin salir", () => {
    const m = { x: 500, y: 600, ancho: 1000, alto: 1200 };
    cerca(estirarMarco(m, "e", 300, 999, foto), { x: 500, y: 600, ancho: 1300, alto: 1200 });
    cerca(estirarMarco(m, "no", -100, -200, foto), { x: 400, y: 400, ancho: 1100, alto: 1400 });
    // Sale de la foto: se detiene en la orilla.
    cerca(estirarMarco(m, "se", 99999, 99999, foto), {
      x: 500,
      y: 600,
      ancho: 2500,
      alto: 3400,
    });
    // Cruza el lado opuesto: se queda en el mínimo, no se voltea.
    cerca(estirarMarco(m, "o", 5000, 0, foto, { minimo: 200 }), {
      x: 1300,
      y: 600,
      ancho: 200,
      alto: 1200,
    });
  });

  it("cuadrado: el más grande que cabe en el marco, centrado; y siempre 1:1 al estirar", () => {
    const m = { x: 500, y: 600, ancho: 1000, alto: 2000 };
    cerca(marcoCuadrado(m, foto), { x: 500, y: 1100, ancho: 1000, alto: 1000 });
    const c = marcoCuadrado(m, foto);
    for (const [zona, dx, dy] of [
      ["se", 300, 50],
      ["no", -80, -400],
      ["e", 250, 0],
      ["n", 0, -300],
      ["so", 9999, 9999],
      ["ne", 99999, -99999],
    ] as const) {
      const r = estirarMarco(c, zona, dx, dy, foto, { forma: "cuadrado", minimo: 150 });
      expect(r.ancho, zona).toBeCloseTo(r.alto, 6);
      expect(r.ancho, zona).toBeGreaterThanOrEqual(150 - 1e-6);
      expect(r.x, zona).toBeGreaterThanOrEqual(-1e-6);
      expect(r.y, zona).toBeGreaterThanOrEqual(-1e-6);
      expect(r.x + r.ancho, zona).toBeLessThanOrEqual(foto.ancho + 1e-6);
      expect(r.y + r.alto, zona).toBeLessThanOrEqual(foto.alto + 1e-6);
    }
    // Esquina: manda el eje que más se movió y la esquina opuesta queda fija.
    cerca(estirarMarco(c, "se", 300, 50, foto, { forma: "cuadrado" }), {
      x: 500,
      y: 1100,
      ancho: 1300,
      alto: 1300,
    });
    // Borde derecho: crece parejo hacia arriba y abajo, alrededor del centro.
    cerca(estirarMarco(c, "e", 200, 0, foto, { forma: "cuadrado" }), {
      x: 500,
      y: 1000,
      ancho: 1200,
      alto: 1200,
    });
    // Se detiene en la primera orilla que toca (arriba: 2100 desde la esquina fija).
    const tope = estirarMarco(c, "ne", 99999, -99999, foto, { forma: "cuadrado" });
    cerca(tope, { x: 500, y: 0, ancho: 2100, alto: 2100 });
  });

  it("el cuadrado de una foto más chica que el mínimo no se sale", () => {
    const chica = { ancho: 40, alto: 30 };
    const r = marcoCuadrado({ x: 0, y: 0, ancho: 40, alto: 30 }, chica, 100);
    expect(r).toEqual({ x: 5, y: 0, ancho: 30, alto: 30 });
  });

  it("zona bajo el dedo: esquinas primero, luego bordes, dentro mueve y fuera nada", () => {
    const m = { x: 100, y: 100, ancho: 200, alto: 300 };
    const radios = { radioEsquina: 30, radioBorde: 20 };
    expect(zonaDelMarco(m, { x: 92, y: 95 }, radios)).toBe("no");
    expect(zonaDelMarco(m, { x: 305, y: 405 }, radios)).toBe("se");
    expect(zonaDelMarco(m, { x: 200, y: 110 }, radios)).toBe("n");
    expect(zonaDelMarco(m, { x: 290, y: 250 }, radios)).toBe("e");
    expect(zonaDelMarco(m, { x: 95, y: 250 }, radios)).toBe("o");
    expect(zonaDelMarco(m, { x: 200, y: 250 }, radios)).toBe("mover");
    expect(zonaDelMarco(m, { x: 20, y: 250 }, radios)).toBeNull();
  });

  it("teclado: flechas mueven el marco o estiran una esquina; en cuadrado sigue 1:1", () => {
    const m = { x: 500, y: 600, ancho: 1000, alto: 1000 };
    expect(marcoConTecla(m, "mover", "Enter", 10, foto)).toBeNull();
    cerca(marcoConTecla(m, "mover", "ArrowLeft", 10, foto)!, { ...m, x: 490 });
    cerca(marcoConTecla(m, "ne", "ArrowUp", 10, foto)!, { ...m, y: 590, alto: 1010 });
    // Cuadrado: hacia fuera crece y hacia dentro encoge, en los dos lados.
    cerca(marcoConTecla(m, "se", "ArrowRight", 10, foto, { forma: "cuadrado" })!, {
      ...m,
      ancho: 1010,
      alto: 1010,
    });
    cerca(marcoConTecla(m, "se", "ArrowUp", 10, foto, { forma: "cuadrado" })!, {
      ...m,
      ancho: 990,
      alto: 990,
    });
    cerca(marcoConTecla(m, "no", "ArrowLeft", 10, foto, { forma: "cuadrado" })!, {
      x: 490,
      y: 590,
      ancho: 1010,
      alto: 1010,
    });
  });

  it("recorte recto: rectángulo de píxeles dentro de la fuente, sin agrandar y con la proporción del marco", () => {
    // Marco en píxeles de la foto completa; la fuente se leyó a la mitad.
    const m = { x: 300, y: 400, ancho: 1200, alto: 1600 };
    const r = recorteRecto(m, foto, { ancho: 1500, alto: 2000 }, 2000);
    expect(r).toEqual({ sx: 150, sy: 200, sw: 600, sh: 800, ancho: 600, alto: 800 });
    // Lado mayor topado a ladoSalida.
    const t = recorteRecto(m, foto, foto, 800);
    expect(t).toMatchObject({ sx: 300, sy: 400, sw: 1200, sh: 1600, ancho: 600, alto: 800 });
    // Cuadrado: sale cuadrado aunque la fuente tenga redondeo distinto por eje.
    const c = recorteRecto(
      { x: 0, y: 0, ancho: 1001, alto: 1001 },
      foto,
      { ancho: 1501, alto: 2000 },
      300,
    );
    expect(c.ancho).toBe(c.alto);
    // Nunca sale de la fuente, aun con un marco en la orilla.
    const o = recorteRecto(marcoCompleto(foto), foto, { ancho: 1499, alto: 1999 }, 4000);
    expect(o.sx + o.sw).toBeLessThanOrEqual(1499);
    expect(o.sy + o.sh).toBeLessThanOrEqual(1999);
  });
});
