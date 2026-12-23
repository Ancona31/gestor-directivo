/**
 * Recorte del documento después de la foto (docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md).
 * Todo en el teléfono, sin IA ni servicios externos: funciones PURAS (números y arreglos de
 * píxeles), probadas con imágenes sintéticas en recorte.test.ts. El componente
 * (src/componentes/fotos/RecorteDocumento.tsx) solo dibuja, mueve esquinas y llama aquí.
 *
 *  - detectarHoja(): propone las cuatro esquinas de la hoja en una versión MUY reducida de la
 *    foto (≈ 320 px de lado mayor, en gris). Umbral de Otsu → región clara (o, si no, oscura)
 *    más grande → agujeros rellenos (el texto de la hoja) → envolvente convexa → el cuadrilátero
 *    de mayor área inscrito en ella. Dice si es "confiable" con reglas simples (tamaño, forma,
 *    contraste, ángulos); si no, las esquinas arrancan en un margen razonable.
 *  - homografia() / enderezar(): corrección de perspectiva (transformación proyectiva de 4
 *    puntos) con muestreo bilineal, a la resolución de salida.
 *
 * Coordenadas de las esquinas: NORMALIZADAS (0–1 del ancho y alto de la foto orientada), en
 * orden: superior izquierda, superior derecha, inferior derecha, inferior izquierda. Así la misma
 * propuesta vale para la imagen de detección, la de pantalla y la de salida.
 */

export interface Punto {
  x: number;
  y: number;
}

/** Superior izquierda, superior derecha, inferior derecha, inferior izquierda. */
export type Cuadrilatero = readonly [Punto, Punto, Punto, Punto];

/** Margen de las esquinas cuando no se encontró la hoja (fracción de cada lado). */
export const MARGEN_SIN_DETECCION = 0.08;

/** Lado mayor de la imagen en la que se detecta: suficiente para una hoja y barato en memoria. */
export const LADO_DETECCION = 320;

export function cuadrilateroConMargen(m: number = MARGEN_SIN_DETECCION): Cuadrilatero {
  return [
    { x: m, y: m },
    { x: 1 - m, y: m },
    { x: 1 - m, y: 1 - m },
    { x: m, y: 1 - m },
  ];
}

export const CUADRILATERO_COMPLETO: Cuadrilatero = cuadrilateroConMargen(0);

// ── Geometría ──────────────────────────────────────────────────────────────────

const cruz = (o: Punto, a: Punto, b: Punto) =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const distancia = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y);

/** Área (con signo positivo) de un polígono simple. */
export function areaPoligono(p: readonly Punto[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

/** ¿Es convexo (y no degenerado)? Sirve para no aceptar esquinas cruzadas al arrastrar. */
export function esConvexo(q: readonly Punto[]): boolean {
  let signo = 0;
  for (let i = 0; i < q.length; i++) {
    const c = cruz(q[i], q[(i + 1) % q.length], q[(i + 2) % q.length]);
    if (Math.abs(c) < 1e-9) return false;
    const s = Math.sign(c);
    if (signo === 0) signo = s;
    else if (s !== signo) return false;
  }
  return true;
}

/** Ángulos interiores en grados. */
export function angulosInteriores(q: readonly Punto[]): number[] {
  return q.map((p, i) => {
    const a = q[(i + q.length - 1) % q.length];
    const b = q[(i + 1) % q.length];
    const v1 = { x: a.x - p.x, y: a.y - p.y };
    const v2 = { x: b.x - p.x, y: b.y - p.y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  });
}

/**
 * Ordena cuatro puntos cualesquiera como superior izquierda, superior derecha, inferior derecha,
 * inferior izquierda (sentido horario en pantalla, y hacia abajo).
 */
export function ordenarEsquinas(p: readonly Punto[]): Cuadrilatero {
  if (p.length !== 4) throw new Error("Se esperaban cuatro esquinas");
  const c = { x: p.reduce((s, q) => s + q.x, 0) / 4, y: p.reduce((s, q) => s + q.y, 0) / 4 };
  const porAngulo = [...p].sort(
    (a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x),
  );
  // Con y hacia abajo, atan2 crece en sentido horario: arranca en la de menor x + y.
  let inicio = 0;
  for (let i = 1; i < 4; i++) {
    if (porAngulo[i].x + porAngulo[i].y < porAngulo[inicio].x + porAngulo[inicio].y) inicio = i;
  }
  const r = [0, 1, 2, 3].map((k) => porAngulo[(inicio + k) % 4]);
  return [r[0], r[1], r[2], r[3]];
}

/** Envolvente convexa (cadena monótona de Andrew), en sentido horario con y hacia abajo. */
export function envolventeConvexa(puntos: readonly Punto[]): Punto[] {
  const p = [...puntos].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length <= 2) return p;
  const abajo: Punto[] = [];
  for (const q of p) {
    while (abajo.length >= 2 && cruz(abajo[abajo.length - 2], abajo[abajo.length - 1], q) <= 0)
      abajo.pop();
    abajo.push(q);
  }
  const arriba: Punto[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (arriba.length >= 2 && cruz(arriba[arriba.length - 2], arriba[arriba.length - 1], q) <= 0)
      arriba.pop();
    arriba.push(q);
  }
  abajo.pop();
  arriba.pop();
  return abajo.concat(arriba);
}

/**
 * Cuadrilátero de mayor área con vértices en la envolvente: arranca en los extremos de x + y y
 * x − y (las cuatro "puntas") y mejora cada esquina recorriendo los vértices entre sus vecinas
 * hasta que ninguna cambia. La envolvente de una hoja tiene pocas decenas de vértices.
 */
export function cuadrilateroMaximo(envolvente: readonly Punto[]): Punto[] | null {
  const n = envolvente.length;
  if (n < 4) return null;
  const extremo = (f: (p: Punto) => number) => {
    let k = 0;
    for (let i = 1; i < n; i++) if (f(envolvente[i]) > f(envolvente[k])) k = i;
    return k;
  };
  let idx = [
    extremo((p) => -(p.x + p.y)),
    extremo((p) => p.x - p.y),
    extremo((p) => p.x + p.y),
    extremo((p) => p.y - p.x),
  ];
  if (new Set(idx).size < 4) {
    // Figura muy girada (≈45°): arranca repartido en la envolvente.
    idx = [0, Math.floor(n / 4), Math.floor(n / 2), Math.floor((3 * n) / 4)];
  }
  idx.sort((a, b) => a - b);
  const area = (k: number[]) => areaPoligono(k.map((i) => envolvente[i]));
  let mejor = area(idx);
  for (let vuelta = 0; vuelta < 20; vuelta++) {
    let cambio = false;
    for (let j = 0; j < 4; j++) {
      const antes = idx[(j + 3) % 4];
      const despues = idx[(j + 1) % 4];
      for (let i = (antes + 1) % n; i !== despues; i = (i + 1) % n) {
        const prueba = [...idx];
        prueba[j] = i;
        const a = area(prueba);
        if (a > mejor + 1e-9) {
          mejor = a;
          idx = prueba;
          cambio = true;
        }
      }
    }
    if (!cambio) break;
  }
  return idx.map((i) => envolvente[i]);
}

// ── Detección de la hoja ───────────────────────────────────────────────────────

export interface ImagenGris {
  ancho: number;
  alto: number;
  /** Luminancia 0–255, fila por fila. */
  datos: Uint8Array | Uint8ClampedArray;
}

export interface Deteccion {
  esquinas: Cuadrilatero;
  confiable: boolean;
  /** Por qué no es confiable (para pruebas y diagnóstico); null si lo es. */
  motivo: string | null;
}

/** RGBA (ImageData) → luminancia (Rec. 601). */
export function grisDeRgba(rgba: Uint8ClampedArray, ancho: number, alto: number): ImagenGris {
  const datos = new Uint8Array(ancho * alto);
  for (let i = 0, j = 0; i < datos.length; i++, j += 4) {
    datos[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  }
  return { ancho, alto, datos };
}

/** Desenfoque de caja 3×3: quita el grano y el texto fino antes del umbral. */
function suavizar(img: ImagenGris): Uint8Array {
  const { ancho: w, alto: h, datos } = img;
  const salida = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          s += datos[yy * w + xx];
          n++;
        }
      }
      salida[y * w + x] = Math.round(s / n);
    }
  }
  return salida;
}

/** Umbral de Otsu (maximiza la varianza entre clases). */
export function umbralOtsu(datos: Uint8Array | Uint8ClampedArray): number {
  const hist = new Array<number>(256).fill(0);
  for (const v of datos) hist[v]++;
  const total = datos.length;
  let suma = 0;
  for (let i = 0; i < 256; i++) suma += i * hist[i];
  let sumaB = 0;
  let pesoB = 0;
  let mejor = 0;
  let umbral = 127;
  for (let t = 0; t < 256; t++) {
    pesoB += hist[t];
    if (pesoB === 0) continue;
    const pesoF = total - pesoB;
    if (pesoF === 0) break;
    sumaB += t * hist[t];
    const mB = sumaB / pesoB;
    const mF = (suma - sumaB) / pesoF;
    const entre = pesoB * pesoF * (mB - mF) * (mB - mF);
    if (entre > mejor) {
      mejor = entre;
      umbral = t;
    }
  }
  return umbral;
}

/**
 * Región conexa (4 vecinos) más grande de la máscara, con sus agujeros rellenos: lo que no es
 * región y no se alcanza desde el borde de la imagen sin cruzarla (el texto y los sellos de la
 * hoja). Devuelve la máscara rellena y cuántos bordes de la imagen toca.
 */
function regionMayor(
  mascara: Uint8Array,
  w: number,
  h: number,
): { region: Uint8Array; area: number; bordes: number } | null {
  const etiqueta = new Int32Array(w * h);
  const pila = new Int32Array(w * h);
  let mejorEtiqueta = 0;
  let mejorArea = 0;
  let siguiente = 1;
  for (let i = 0; i < w * h; i++) {
    if (!mascara[i] || etiqueta[i]) continue;
    let tope = 0;
    pila[tope++] = i;
    etiqueta[i] = siguiente;
    let area = 0;
    while (tope > 0) {
      const k = pila[--tope];
      area++;
      const x = k % w;
      const vecinos = [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w];
      for (const v of vecinos) {
        if (v < 0 || v >= w * h || !mascara[v] || etiqueta[v]) continue;
        etiqueta[v] = siguiente;
        pila[tope++] = v;
      }
    }
    if (area > mejorArea) {
      mejorArea = area;
      mejorEtiqueta = siguiente;
    }
    siguiente++;
  }
  if (!mejorEtiqueta) return null;

  // Fondo alcanzable desde el borde por fuera de la región.
  const fuera = new Uint8Array(w * h);
  let tope = 0;
  const sembrar = (k: number) => {
    if (etiqueta[k] !== mejorEtiqueta && !fuera[k]) {
      fuera[k] = 1;
      pila[tope++] = k;
    }
  };
  for (let x = 0; x < w; x++) {
    sembrar(x);
    sembrar((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    sembrar(y * w);
    sembrar(y * w + w - 1);
  }
  while (tope > 0) {
    const k = pila[--tope];
    const x = k % w;
    if (x > 0) sembrar(k - 1);
    if (x < w - 1) sembrar(k + 1);
    if (k - w >= 0) sembrar(k - w);
    if (k + w < w * h) sembrar(k + w);
  }
  const region = new Uint8Array(w * h);
  let area = 0;
  for (let i = 0; i < w * h; i++) {
    if (!fuera[i]) {
      region[i] = 1;
      area++;
    }
  }
  let bordes = 0;
  const tocaFila = (y: number) => {
    for (let x = 0; x < w; x++) if (region[y * w + x]) return true;
    return false;
  };
  const tocaColumna = (x: number) => {
    for (let y = 0; y < h; y++) if (region[y * w + x]) return true;
    return false;
  };
  if (tocaFila(0)) bordes++;
  if (tocaFila(h - 1)) bordes++;
  if (tocaColumna(0)) bordes++;
  if (tocaColumna(w - 1)) bordes++;
  return { region, area, bordes };
}

/** Puntos del contorno de la región (esquinas exteriores de los píxeles del borde). */
function contorno(region: Uint8Array, w: number, h: number): Punto[] {
  const puntos: Punto[] = [];
  for (let y = 0; y < h; y++) {
    // Por fila, solo el primero y el último: basta para la envolvente convexa.
    let primero = -1;
    let ultimo = -1;
    for (let x = 0; x < w; x++) {
      if (region[y * w + x]) {
        if (primero < 0) primero = x;
        ultimo = x;
      }
    }
    if (primero < 0) continue;
    puntos.push({ x: primero, y }, { x: primero, y: y + 1 });
    puntos.push({ x: ultimo + 1, y }, { x: ultimo + 1, y: y + 1 });
  }
  return puntos;
}

interface Candidato {
  esquinas: Punto[];
  area: number;
  motivo: string | null;
}

function evaluar(
  suave: Uint8Array,
  w: number,
  h: number,
  umbral: number,
  claro: boolean,
): Candidato | null {
  const mascara = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++)
    mascara[i] = (claro ? suave[i] > umbral : suave[i] <= umbral) ? 1 : 0;
  const r = regionMayor(mascara, w, h);
  if (!r) return null;
  const fraccion = r.area / (w * h);
  const env = envolventeConvexa(contorno(r.region, w, h));
  const q = cuadrilateroMaximo(env);
  if (!q) return null;
  const areaQ = areaPoligono(q);
  const areaEnv = areaPoligono(env);
  // Contraste: media dentro de la región contra la de fuera.
  let sDentro = 0;
  let sFuera = 0;
  let nFuera = 0;
  for (let i = 0; i < w * h; i++) {
    if (r.region[i]) sDentro += suave[i];
    else {
      sFuera += suave[i];
      nFuera++;
    }
  }
  const contraste = nFuera ? Math.abs(sDentro / r.area - sFuera / nFuera) : 0;
  const angulos = angulosInteriores(ordenarEsquinas(q));
  let motivo: string | null = null;
  if (fraccion < 0.1) motivo = "La hoja ocupa muy poco de la foto";
  else if (fraccion > 0.97 || r.bordes >= 3)
    motivo = "La hoja llena la foto o el fondo es del mismo tono";
  else if (contraste < 28) motivo = "Poco contraste entre la hoja y el fondo";
  else if (areaQ / areaEnv < 0.9 || areaQ / r.area < 0.85 || areaQ / r.area > 1.15)
    motivo = "La región no tiene forma de hoja";
  else if (!esConvexo(ordenarEsquinas(q)) || angulos.some((a) => a < 35 || a > 145))
    motivo = "Las esquinas no forman un rectángulo en perspectiva";
  return { esquinas: q, area: r.area, motivo };
}

/**
 * Propone las esquinas de la hoja. `img` es la foto ya ORIENTADA y reducida (≈ LADO_DETECCION).
 * Prueba la región clara (hoja sobre fondo oscuro, lo normal) y la oscura (placa sobre negatoscopio,
 * pantalla clara alrededor); se queda con la confiable más grande. Si ninguna lo es, devuelve el
 * margen de MARGEN_SIN_DETECCION con confiable = false.
 */
export function detectarHoja(img: ImagenGris): Deteccion {
  const { ancho: w, alto: h } = img;
  if (w < 16 || h < 16) {
    return {
      esquinas: cuadrilateroConMargen(),
      confiable: false,
      motivo: "Imagen demasiado chica",
    };
  }
  const suave = suavizar(img);
  const umbral = umbralOtsu(suave);
  const candidatos = [
    evaluar(suave, w, h, umbral, true),
    evaluar(suave, w, h, umbral, false),
  ].filter((c): c is Candidato => c !== null);
  const buenos = candidatos.filter((c) => c.motivo === null).sort((a, b) => b.area - a.area);
  if (buenos.length === 0) {
    return {
      esquinas: cuadrilateroConMargen(),
      confiable: false,
      motivo: candidatos[0]?.motivo ?? "No se encontró una región",
    };
  }
  const q = ordenarEsquinas(buenos[0].esquinas);
  // El borde de la hoja en la imagen reducida es una franja mezclada con la mesa: se mete cada
  // esquina ~1 px de detección hacia el centro para que el recorte no arrastre una línea oscura.
  const c = { x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 };
  const n = q.map((p) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y) || 1;
    const k = Math.min(1.2, d * 0.2) / d;
    return {
      x: Math.min(1, Math.max(0, (p.x - (p.x - c.x) * k) / w)),
      y: Math.min(1, Math.max(0, (p.y - (p.y - c.y) * k) / h)),
    };
  });
  return { esquinas: [n[0], n[1], n[2], n[3]], confiable: true, motivo: null };
}

// ── Homografía y enderezado ────────────────────────────────────────────────────

/** Matriz 3×3 por filas: [h0 h1 h2; h3 h4 h5; h6 h7 1]. */
export type Homografia = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/**
 * Homografía que lleva cada punto de `desde` al correspondiente de `hacia` (cuatro pares, sin
 * tres alineados). Sistema lineal de 8×8 resuelto por eliminación con pivoteo parcial.
 */
export function homografia(desde: readonly Punto[], hacia: readonly Punto[]): Homografia {
  if (desde.length !== 4 || hacia.length !== 4) throw new Error("Se esperaban cuatro pares");
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = desde[i];
    const { x: u, y: v } = hacia[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let piv = c;
    for (let f = c + 1; f < 8; f++) if (Math.abs(A[f][c]) > Math.abs(A[piv][c])) piv = f;
    if (Math.abs(A[piv][c]) < 1e-12) throw new Error("Las esquinas no definen una perspectiva");
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let f = 0; f < 8; f++) {
      if (f === c) continue;
      const k = A[f][c] / A[c][c];
      if (k === 0) continue;
      for (let j = c; j < 9; j++) A[f][j] -= k * A[c][j];
    }
  }
  const h = A.map((fila, i) => fila[8] / fila[i]);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function aplicarHomografia(H: Homografia, p: Punto): Punto {
  const d = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / d, y: (H[3] * p.x + H[4] * p.y + H[5]) / d };
}

/**
 * Tamaño del documento enderezado, en píxeles: el lado más largo de cada par opuesto del
 * cuadrilátero (en píxeles de la foto), reducido para que el lado mayor no pase de `ladoMaximo`.
 * Nunca agranda.
 */
export function tamanoEnderezado(
  esquinasPx: Cuadrilatero,
  ladoMaximo: number,
): { ancho: number; alto: number } {
  const [a, b, c, d] = esquinasPx;
  const ancho = Math.max(distancia(a, b), distancia(d, c));
  const alto = Math.max(distancia(a, d), distancia(b, c));
  const escala = Math.min(1, ladoMaximo / Math.max(ancho, alto));
  return {
    ancho: Math.max(1, Math.round(ancho * escala)),
    alto: Math.max(1, Math.round(alto * escala)),
  };
}

export interface ImagenRgba {
  ancho: number;
  alto: number;
  /** RGBA, fila por fila (como ImageData.data). */
  datos: Uint8ClampedArray;
}

/**
 * Endereza el cuadrilátero `esquinasPx` (en píxeles de `origen`) a un rectángulo de
 * ancho × alto, con muestreo bilineal (deformación inversa: por cada píxel de salida, su punto en
 * la foto). Lo de fuera de la foto queda blanco.
 */
export function enderezar(
  origen: ImagenRgba,
  esquinasPx: Cuadrilatero,
  ancho: number,
  alto: number,
): ImagenRgba {
  const H = homografia(
    [
      { x: 0, y: 0 },
      { x: ancho, y: 0 },
      { x: ancho, y: alto },
      { x: 0, y: alto },
    ],
    esquinasPx,
  );
  const salida = new Uint8ClampedArray(ancho * alto * 4);
  const { ancho: W, alto: Hh, datos: o } = origen;
  const maxX = W - 1;
  const maxY = Hh - 1;
  for (let y = 0; y < alto; y++) {
    const cy = y + 0.5;
    // Fila: numeradores y denominador lineales en x.
    let nx = H[0] * 0.5 + H[1] * cy + H[2];
    let ny = H[3] * 0.5 + H[4] * cy + H[5];
    let dd = H[6] * 0.5 + H[7] * cy + H[8];
    let k = y * ancho * 4;
    for (let x = 0; x < ancho; x++, k += 4, nx += H[0], ny += H[3], dd += H[6]) {
      const sx = nx / dd - 0.5;
      const sy = ny / dd - 0.5;
      if (sx < -0.5 || sy < -0.5 || sx > maxX + 0.5 || sy > maxY + 0.5) {
        salida[k] = salida[k + 1] = salida[k + 2] = salida[k + 3] = 255;
        continue;
      }
      const x0c = Math.min(maxX, Math.max(0, Math.floor(sx)));
      const y0c = Math.min(maxY, Math.max(0, Math.floor(sy)));
      const x1 = Math.min(maxX, x0c + 1);
      const y1 = Math.min(maxY, y0c + 1);
      const fx = Math.min(1, Math.max(0, sx - x0c));
      const fy = Math.min(1, Math.max(0, sy - y0c));
      const i00 = (y0c * W + x0c) * 4;
      const i10 = (y0c * W + x1) * 4;
      const i01 = (y1 * W + x0c) * 4;
      const i11 = (y1 * W + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      salida[k] = o[i00] * w00 + o[i10] * w10 + o[i01] * w01 + o[i11] * w11;
      salida[k + 1] = o[i00 + 1] * w00 + o[i10 + 1] * w10 + o[i01 + 1] * w01 + o[i11 + 1] * w11;
      salida[k + 2] = o[i00 + 2] * w00 + o[i10 + 2] * w10 + o[i01 + 2] * w01 + o[i11 + 2] * w11;
      salida[k + 3] = 255;
    }
  }
  return { ancho, alto, datos: salida };
}

/**
 * Escala a la que conviene leer la foto para enderezarla: la necesaria para que el
 * cuadrilátero tenga ~1.25× los píxeles de salida (sin agrandar), y nunca más de `ladoFuente`
 * píxeles de lado mayor (memoria del lienzo en el iPhone: una foto de 12 MP no se lee entera).
 */
export function escalaDeFuente(
  foto: { ancho: number; alto: number },
  esquinas: Cuadrilatero,
  ladoSalida: number,
  ladoFuente = 3200,
): number {
  const px = esquinas.map((p) => ({
    x: p.x * foto.ancho,
    y: p.y * foto.alto,
  })) as unknown as Cuadrilatero;
  const t = tamanoEnderezado(px, Number.POSITIVE_INFINITY);
  const necesaria = (ladoSalida * 1.25) / Math.max(t.ancho, t.alto);
  const porMemoria = ladoFuente / Math.max(foto.ancho, foto.alto);
  return Math.min(1, necesaria, porMemoria);
}

/** Mueve una esquina sin salir de la foto ni cruzar el cuadrilátero (si cruzaría, no se mueve). */
export function moverEsquina(q: Cuadrilatero, i: number, p: Punto): Cuadrilatero {
  const nuevo = [...q] as Punto[];
  nuevo[i] = { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) };
  return esConvexo(nuevo) ? [nuevo[0], nuevo[1], nuevo[2], nuevo[3]] : q;
}

// ── Marco recto (recorte rectangular, como el del celular) ─────────────────────
//
// El marco es un rectángulo de ángulos rectos alineado con la foto. Todo en las unidades del
// `lienzo` que se pase (el componente usa los píxeles de la foto orientada completa, así
// «Cuadrado» es 1:1 en la foto de verdad); `minimo` es el lado más chico permitido en esas
// unidades. Nunca sale del lienzo.

export interface Marco {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface Lienzo {
  ancho: number;
  alto: number;
}

/** De dónde se tomó el marco: moverlo entero, un borde (n, s, e, o) o una esquina. */
export type ZonaMarco = "mover" | "n" | "s" | "e" | "o" | "no" | "ne" | "se" | "so";

export type FormaMarco = "libre" | "cuadrado";

/** Esquinas del marco en el orden de siempre (superior izquierda, derecha, inferior…). */
export const ESQUINAS_MARCO = ["no", "ne", "se", "so"] as const;

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** El lado mínimo no puede pasar del lienzo (una foto diminuta). */
const minimoEn = (minimo: number, lienzo: Lienzo) =>
  Math.max(0, Math.min(minimo, lienzo.ancho, lienzo.alto));

/** El marco con margen de `m` (fracción de cada lado), como arrancan hoy las esquinas. */
export function marcoConMargen(lienzo: Lienzo, m: number = MARGEN_SIN_DETECCION): Marco {
  return {
    x: lienzo.ancho * m,
    y: lienzo.alto * m,
    ancho: lienzo.ancho * (1 - 2 * m),
    alto: lienzo.alto * (1 - 2 * m),
  };
}

export const marcoCompleto = (lienzo: Lienzo): Marco => marcoConMargen(lienzo, 0);

/** ¿El marco abarca toda la foto? (con tolerancia de una milésima del lado). */
export function esMarcoCompleto(m: Marco, lienzo: Lienzo): boolean {
  const tx = lienzo.ancho * 1e-3;
  const ty = lienzo.alto * 1e-3;
  return m.x <= tx && m.y <= ty && m.ancho >= lienzo.ancho - tx && m.alto >= lienzo.alto - ty;
}

/** Lleva el marco a que quepa en el lienzo (tamaño y posición), sin deformarlo si cabe. */
export function ajustarMarco(m: Marco, lienzo: Lienzo, minimo = 0): Marco {
  const min = minimoEn(minimo, lienzo);
  const ancho = limitar(m.ancho, min, lienzo.ancho);
  const alto = limitar(m.alto, min, lienzo.alto);
  return {
    x: limitar(m.x, 0, lienzo.ancho - ancho),
    y: limitar(m.y, 0, lienzo.alto - alto),
    ancho,
    alto,
  };
}

/** Mueve el marco entero `dx`, `dy` sin que salga de la foto (se detiene en la orilla). */
export function moverMarco(m: Marco, dx: number, dy: number, lienzo: Lienzo): Marco {
  return {
    x: limitar(m.x + dx, 0, Math.max(0, lienzo.ancho - m.ancho)),
    y: limitar(m.y + dy, 0, Math.max(0, lienzo.alto - m.alto)),
    ancho: m.ancho,
    alto: m.alto,
  };
}

/** El cuadrado más grande que cabe en el marco, centrado en él (al pasar a «Cuadrado»). */
export function marcoCuadrado(m: Marco, lienzo: Lienzo, minimo = 0): Marco {
  const lado = Math.min(
    Math.max(minimoEn(minimo, lienzo), Math.min(m.ancho, m.alto)),
    lienzo.ancho,
    lienzo.alto,
  );
  const cx = m.x + m.ancho / 2;
  const cy = m.y + m.alto / 2;
  return {
    x: limitar(cx - lado / 2, 0, lienzo.ancho - lado),
    y: limitar(cy - lado / 2, 0, lienzo.alto - lado),
    ancho: lado,
    alto: lado,
  };
}

/**
 * Estira el marco desde una esquina o un borde. `inicial` es el marco al tomarlo y `dx`, `dy` el
 * desplazamiento TOTAL desde entonces (así no se acumula redondeo). La esquina o el borde
 * opuesto queda fijo. En «cuadrado» sigue 1:1: desde una esquina manda el eje que más se movió;
 * desde un borde, el otro eje crece parejo alrededor de su centro. Nunca baja de `minimo` ni sale
 * de la foto.
 */
export function estirarMarco(
  inicial: Marco,
  zona: Exclude<ZonaMarco, "mover">,
  dx: number,
  dy: number,
  lienzo: Lienzo,
  { forma = "libre", minimo = 0 }: { forma?: FormaMarco; minimo?: number } = {},
): Marco {
  const min = minimoEn(minimo, lienzo);
  const W = lienzo.ancho;
  const H = lienzo.alto;
  let x0 = inicial.x;
  let y0 = inicial.y;
  let x1 = inicial.x + inicial.ancho;
  let y1 = inicial.y + inicial.alto;
  const oeste = zona.includes("o");
  const este = zona.includes("e");
  const norte = zona.includes("n");
  const sur = zona.includes("s");

  if (forma === "libre") {
    if (oeste) x0 = limitar(x0 + dx, 0, x1 - min);
    if (este) x1 = limitar(x1 + dx, x0 + min, W);
    if (norte) y0 = limitar(y0 + dy, 0, y1 - min);
    if (sur) y1 = limitar(y1 + dy, y0 + min, H);
    return { x: x0, y: y0, ancho: x1 - x0, alto: y1 - y0 };
  }

  if (zona.length === 2) {
    // Esquina: la opuesta queda fija; el lado es la mayor de las dos proyecciones.
    const ax = oeste ? x1 : x0;
    const ay = norte ? y1 : y0;
    const sx = oeste ? -1 : 1;
    const sy = norte ? -1 : 1;
    const cx = (oeste ? x0 : x1) + dx;
    const cy = (norte ? y0 : y1) + dy;
    const max = Math.min(sx > 0 ? W - ax : ax, sy > 0 ? H - ay : ay);
    const lado = limitar(Math.max((cx - ax) * sx, (cy - ay) * sy), Math.min(min, max), max);
    return {
      x: sx > 0 ? ax : ax - lado,
      y: sy > 0 ? ay : ay - lado,
      ancho: lado,
      alto: lado,
    };
  }
  const cxm = (x0 + x1) / 2;
  const cym = (y0 + y1) / 2;
  if (este || oeste) {
    const ax = este ? x0 : x1;
    const sx = este ? 1 : -1;
    const max = Math.min(sx > 0 ? W - ax : ax, 2 * Math.min(cym, H - cym));
    const lado = limitar(inicial.ancho + dx * sx, Math.min(min, max), max);
    return { x: sx > 0 ? ax : ax - lado, y: cym - lado / 2, ancho: lado, alto: lado };
  }
  const ay = sur ? y0 : y1;
  const sy = sur ? 1 : -1;
  const max = Math.min(sy > 0 ? H - ay : ay, 2 * Math.min(cxm, W - cxm));
  const lado = limitar(inicial.alto + dy * sy, Math.min(min, max), max);
  return { x: cxm - lado / 2, y: sy > 0 ? ay : ay - lado, ancho: lado, alto: lado };
}

/**
 * Qué parte del marco queda bajo el dedo `p` (mismas unidades que el marco): una esquina si está
 * a menos de `radioEsquina`, un borde a menos de `radioBorde`, dentro para moverlo; null fuera.
 */
export function zonaDelMarco(
  m: Marco,
  p: Punto,
  { radioEsquina, radioBorde }: { radioEsquina: number; radioBorde: number },
): ZonaMarco | null {
  const x0 = m.x;
  const y0 = m.y;
  const x1 = m.x + m.ancho;
  const y1 = m.y + m.alto;
  const esquinas: [ZonaMarco, number, number][] = [
    ["no", x0, y0],
    ["ne", x1, y0],
    ["se", x1, y1],
    ["so", x0, y1],
  ];
  let mejor: ZonaMarco | null = null;
  let dist = radioEsquina;
  for (const [z, x, y] of esquinas) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < dist) {
      dist = d;
      mejor = z;
    }
  }
  if (mejor) return mejor;
  const dentroX = p.x > x0 && p.x < x1;
  const dentroY = p.y > y0 && p.y < y1;
  const bordes: [ZonaMarco, number, boolean][] = [
    ["n", Math.abs(p.y - y0), dentroX],
    ["s", Math.abs(p.y - y1), dentroX],
    ["o", Math.abs(p.x - x0), dentroY],
    ["e", Math.abs(p.x - x1), dentroY],
  ];
  let borde: ZonaMarco | null = null;
  let dBorde = radioBorde;
  for (const [z, d, dentro] of bordes) {
    if (dentro && d < dBorde) {
      dBorde = d;
      borde = z;
    }
  }
  if (borde) return borde;
  return dentroX && dentroY ? "mover" : null;
}

/**
 * Teclado: las flechas mueven el marco («mover») o estiran desde una esquina, `paso` unidades.
 * En «cuadrado», desde una esquina la flecha cambia el lado (hacia fuera crece, hacia dentro
 * encoge) y la esquina opuesta queda fija. Devuelve null si la tecla no es una flecha.
 */
export function marcoConTecla(
  m: Marco,
  objetivo: "mover" | (typeof ESQUINAS_MARCO)[number],
  tecla: string,
  paso: number,
  lienzo: Lienzo,
  opciones: { forma?: FormaMarco; minimo?: number } = {},
): Marco | null {
  const d: Record<string, [number, number]> = {
    ArrowLeft: [-paso, 0],
    ArrowRight: [paso, 0],
    ArrowUp: [0, -paso],
    ArrowDown: [0, paso],
  };
  const v = d[tecla];
  if (!v) return null;
  const [dx, dy] = v;
  if (objetivo === "mover") return moverMarco(m, dx, dy, lienzo);
  if (opciones.forma !== "cuadrado") return estirarMarco(m, objetivo, dx, dy, lienzo, opciones);
  // Cuadrado: el cambio del lado sale del eje de la flecha y se aplica en los dos.
  const sx = objetivo.includes("o") ? -1 : 1;
  const sy = objetivo.includes("n") ? -1 : 1;
  const cambio = dx !== 0 ? dx * sx : dy * sy;
  return estirarMarco(m, objetivo, cambio * sx, cambio * sy, lienzo, opciones);
}

/** El marco (en unidades del lienzo) como cuadrilátero normalizado, para la misma tubería. */
export function cuadrilateroDeMarco(m: Marco, lienzo: Lienzo): Cuadrilatero {
  const x0 = m.x / lienzo.ancho;
  const y0 = m.y / lienzo.alto;
  const x1 = (m.x + m.ancho) / lienzo.ancho;
  const y1 = (m.y + m.alto) / lienzo.alto;
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/**
 * Recorte recto a resolución de salida: el marco (en unidades de `lienzo`) llevado a los píxeles
 * de la `fuente` (la foto ya leída a su escala) como rectángulo de píxeles enteros dentro de ella,
 * y el tamaño de salida con el lado mayor ≤ `ladoSalida`, sin agrandar y con la MISMA proporción
 * del marco (un cuadrado sale cuadrado). Sin perspectiva: se copia tal cual, no se deforma.
 */
export function recorteRecto(
  m: Marco,
  lienzo: Lienzo,
  fuente: Lienzo,
  ladoSalida: number,
): { sx: number; sy: number; sw: number; sh: number; ancho: number; alto: number } {
  const kx = fuente.ancho / lienzo.ancho;
  const ky = fuente.alto / lienzo.alto;
  const sx = limitar(Math.round(m.x * kx), 0, fuente.ancho - 1);
  const sy = limitar(Math.round(m.y * ky), 0, fuente.alto - 1);
  const sw = limitar(Math.round(m.ancho * kx), 1, fuente.ancho - sx);
  const sh = limitar(Math.round(m.alto * ky), 1, fuente.alto - sy);
  // La proporción sale del marco (no de los píxeles redondeados): 1:1 queda 1:1.
  const ancho = m.ancho * kx;
  const alto = m.alto * ky;
  const escala = Math.min(1, ladoSalida / Math.max(ancho, alto));
  const proporcion = m.ancho / m.alto;
  let salidaAncho = Math.max(1, Math.round(ancho * escala));
  let salidaAlto = Math.max(1, Math.round(alto * escala));
  if (Math.abs(proporcion - 1) < 1e-6) salidaAncho = salidaAlto = Math.min(salidaAncho, salidaAlto);
  return { sx, sy, sw, sh, ancho: salidaAncho, alto: salidaAlto };
}
