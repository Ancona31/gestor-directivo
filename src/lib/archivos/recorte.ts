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
