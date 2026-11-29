/**
 * Preprocesamiento de la foto, en arreglos de píxeles (sin canvas: se prueba con Vitest).
 * Todo corre en el navegador del usuario; la imagen no sale del dispositivo.
 */

/** Imagen en grises: un byte por píxel, fila por fila. */
export interface Gris {
  ancho: number;
  alto: number;
  datos: Uint8Array;
}

export interface Rect {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** RGBA (ImageData) → grises por luminancia (Rec. 601). */
export function grisDeRgba(rgba: Uint8ClampedArray, ancho: number, alto: number): Gris {
  const datos = new Uint8Array(ancho * alto);
  for (let i = 0, j = 0; j < datos.length; i += 4, j++) {
    datos[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  }
  return { ancho, alto, datos };
}

/**
 * Corrige sombras y contraluz: divide cada píxel entre el "fondo" local (el papel), estimado
 * como el máximo por bloques suavizado. El papel queda blanco parejo y la tinta oscura, aunque
 * media hoja esté en sombra. Luego estira el contraste (percentil 2 → negro).
 */
export function normalizarIluminacion(g: Gris, bloque = 24): Gris {
  const { ancho, alto, datos } = g;
  const bx = Math.ceil(ancho / bloque);
  const by = Math.ceil(alto / bloque);
  const maximos = new Float32Array(bx * by);
  for (let y = 0; y < alto; y++) {
    const fila = Math.floor(y / bloque) * bx;
    for (let x = 0; x < ancho; x++) {
      const k = fila + Math.floor(x / bloque);
      const v = datos[y * ancho + x];
      if (v > maximos[k]) maximos[k] = v;
    }
  }
  // Suavizado 3×3 de los máximos (quita los saltos entre bloques).
  const fondo = new Float32Array(bx * by);
  for (let j = 0; j < by; j++) {
    for (let i = 0; i < bx; i++) {
      let suma = 0;
      let n = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          const jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= bx || jj >= by) continue;
          suma += maximos[jj * bx + ii];
          n++;
        }
      }
      fondo[j * bx + i] = Math.max(24, suma / n);
    }
  }
  // División con interpolación bilineal del fondo.
  const salida = new Uint8Array(ancho * alto);
  for (let y = 0; y < alto; y++) {
    const fy = Math.min(by - 1, Math.max(0, (y + 0.5) / bloque - 0.5));
    const j0 = Math.floor(fy);
    const j1 = Math.min(by - 1, j0 + 1);
    const ty = fy - j0;
    for (let x = 0; x < ancho; x++) {
      const fx = Math.min(bx - 1, Math.max(0, (x + 0.5) / bloque - 0.5));
      const i0 = Math.floor(fx);
      const i1 = Math.min(bx - 1, i0 + 1);
      const tx = fx - i0;
      const f =
        (fondo[j0 * bx + i0] * (1 - tx) + fondo[j0 * bx + i1] * tx) * (1 - ty) +
        (fondo[j1 * bx + i0] * (1 - tx) + fondo[j1 * bx + i1] * tx) * ty;
      salida[y * ancho + x] = Math.min(255, (datos[y * ancho + x] / f) * 255);
    }
  }
  return estirarContraste({ ancho, alto, datos: salida });
}

/** Estira el histograma: el percentil `bajo` va a 0 y el `alto` a 255. */
export function estirarContraste(g: Gris, bajo = 0.02, altoP = 0.98): Gris {
  const hist = new Uint32Array(256);
  for (const v of g.datos) hist[v]++;
  const total = g.datos.length;
  let acumulado = 0;
  let lo = 0;
  let hi = 255;
  for (let v = 0; v < 256; v++) {
    acumulado += hist[v];
    if (acumulado <= total * bajo) lo = v;
    if (acumulado <= total * altoP) hi = v;
  }
  if (hi <= lo + 10) return g;
  const datos = new Uint8Array(g.datos.length);
  const escala = 255 / (hi - lo);
  for (let i = 0; i < datos.length; i++) {
    datos[i] = Math.max(0, Math.min(255, (g.datos[i] - lo) * escala));
  }
  return { ancho: g.ancho, alto: g.alto, datos };
}

/** Reduce la imagen a escala (promedio por bloques enteros). */
export function reducir(g: Gris, factor: number): Gris {
  const f = Math.max(1, Math.floor(factor));
  if (f === 1) return g;
  const ancho = Math.floor(g.ancho / f);
  const alto = Math.floor(g.alto / f);
  const datos = new Uint8Array(ancho * alto);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      let s = 0;
      for (let dy = 0; dy < f; dy++) {
        const base = (y * f + dy) * g.ancho + x * f;
        for (let dx = 0; dx < f; dx++) s += g.datos[base + dx];
      }
      datos[y * ancho + x] = s / (f * f);
    }
  }
  return { ancho, alto, datos };
}

/**
 * Inclinación del texto en grados (positivo = la hoja está girada en sentido horario y hay que
 * girarla al revés). Perfil de proyección: con el ángulo correcto, los renglones de tinta se
 * acumulan en pocas filas y la varianza del perfil es máxima. Barato: se hace sobre la imagen
 * reducida y solo con los píxeles de tinta.
 */
export function estimarInclinacion(g: Gris, maximo = 10): number {
  const reducida = reducir(g, Math.max(1, Math.round(Math.max(g.ancho, g.alto) / 700)));
  const { ancho, alto, datos } = reducida;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 1; y < alto - 1; y++) {
    for (let x = 1; x < ancho - 1; x++) {
      if (datos[y * ancho + x] < 110) {
        xs.push(x - ancho / 2);
        ys.push(y - alto / 2);
      }
    }
  }
  if (xs.length < 50) return 0;
  const diagonal = Math.ceil(Math.hypot(ancho, alto));
  const perfil = new Float64Array(diagonal * 2 + 2);
  const puntaje = (grados: number) => {
    const r = (grados * Math.PI) / 180;
    const s = Math.sin(r);
    const c = Math.cos(r);
    perfil.fill(0);
    for (let i = 0; i < xs.length; i++) {
      perfil[Math.round(ys[i] * c - xs[i] * s) + diagonal]++;
    }
    let suma = 0;
    let suma2 = 0;
    for (const v of perfil) {
      suma += v;
      suma2 += v * v;
    }
    return suma2 / perfil.length - (suma / perfil.length) ** 2;
  };
  let mejor = 0;
  let mejorPuntaje = -1;
  for (let a = -maximo; a <= maximo; a += 0.5) {
    const p = puntaje(a);
    if (p > mejorPuntaje) {
      mejorPuntaje = p;
      mejor = a;
    }
  }
  const grueso = mejor;
  for (let a = grueso - 0.4; a <= grueso + 0.4; a += 0.1) {
    const p = puntaje(a);
    if (p > mejorPuntaje) {
      mejorPuntaje = p;
      mejor = a;
    }
  }
  return Math.round(mejor * 10) / 10;
}

/** Recorta un rectángulo a los límites de la imagen; null si queda vacío. */
export function acotar(r: Rect, ancho: number, alto: number): Rect | null {
  const x = Math.max(0, Math.floor(r.x));
  const y = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(ancho, Math.ceil(r.x + r.ancho));
  const y1 = Math.min(alto, Math.ceil(r.y + r.alto));
  if (x1 - x < 2 || y1 - y < 2) return null;
  return { x, y, ancho: x1 - x, alto: y1 - y };
}

/**
 * Fracción de píxeles con tinta de sello dentro de un rectángulo de la imagen RGBA: azul o
 * morado (el azul domina al rojo y al verde) o rojo intenso. El texto impreso es negro o gris y
 * las sombras y el contraluz son cálidos (rojo ≥ verde ≥ azul): no cuentan. Se mira el tono y no
 * solo la saturación porque la compresión JPEG diluye el color de los trazos finos.
 */
export function fraccionColor(
  rgba: Uint8ClampedArray,
  ancho: number,
  alto: number,
  rect: Rect,
): number {
  const r = acotar(rect, ancho, alto);
  if (!r) return 0;
  let color = 0;
  for (let y = r.y; y < r.y + r.alto; y++) {
    for (let x = r.x; x < r.x + r.ancho; x++) {
      const i = (y * ancho + x) * 4;
      const rojo = rgba[i];
      const verde = rgba[i + 1];
      const azul = rgba[i + 2];
      if (azul - Math.max(rojo, verde) > 12 || rojo - Math.max(verde, azul) > 40) color++;
    }
  }
  return color / (r.ancho * r.alto);
}

/**
 * Nitidez de un rectángulo: promedio del gradiente fuerte en los bordes de la tinta. Una zona
 * desenfocada tiene bordes suaves (gradiente bajo) aunque se vea texto.
 */
export function nitidez(g: Gris, rect: Rect): number {
  const r = acotar(rect, g.ancho, g.alto);
  if (!r) return 0;
  const { ancho, datos } = g;
  const gradientes: number[] = [];
  for (let y = Math.max(1, r.y); y < Math.min(g.alto - 1, r.y + r.alto); y++) {
    for (let x = Math.max(1, r.x); x < Math.min(ancho - 1, r.x + r.ancho); x++) {
      const i = y * ancho + x;
      const gx = datos[i + 1] - datos[i - 1];
      const gy = datos[i + ancho] - datos[i - ancho];
      const m = Math.abs(gx) + Math.abs(gy);
      if (m > 20) gradientes.push(m);
    }
  }
  if (gradientes.length < 20) return 0;
  gradientes.sort((a, b) => b - a);
  // El 10 % más fuerte: depende del borde de la letra, no de cuánta tinta hay.
  const n = Math.max(1, Math.floor(gradientes.length * 0.1));
  let s = 0;
  for (let i = 0; i < n; i++) s += gradientes[i];
  return s / n;
}

/** Recorta un rectángulo (ya acotado) de una imagen en grises. */
export function recortar(g: Gris, r: Rect): Gris {
  const datos = new Uint8Array(r.ancho * r.alto);
  for (let y = 0; y < r.alto; y++) {
    datos.set(
      g.datos.subarray((r.y + y) * g.ancho + r.x, (r.y + y) * g.ancho + r.x + r.ancho),
      y * r.ancho,
    );
  }
  return { ancho: r.ancho, alto: r.alto, datos };
}

/**
 * Borra las líneas del formulario (bordes de recuadros y casillas) de un recorte: filas con
 * tinta en más del 60 % del ancho y, si `columnas`, columnas con tinta en más del 55 % del alto.
 * Solo para recortes de casillas (edad, año): en un renglón de texto el trazo de una letra alta
 * podría pasar del umbral de columna.
 */
export function quitarLineas(g: Gris, { columnas = false } = {}): Gris {
  const { ancho, alto } = g;
  const datos = g.datos.slice();
  const tinta = (v: number) => v < 128;
  for (let y = 0; y < alto; y++) {
    let n = 0;
    for (let x = 0; x < ancho; x++) if (tinta(g.datos[y * ancho + x])) n++;
    if (n > ancho * 0.6) datos.fill(255, y * ancho, (y + 1) * ancho);
  }
  if (columnas) {
    for (let x = 0; x < ancho; x++) {
      let n = 0;
      for (let y = 0; y < alto; y++) if (tinta(g.datos[y * ancho + x])) n++;
      if (n > alto * 0.55) for (let y = 0; y < alto; y++) datos[y * ancho + x] = 255;
    }
  }
  return { ancho, alto, datos };
}

/**
 * Borra de toda la hoja los trazos rectos largos y DELGADOS (bordes de recuadros, renglones de la
 * tabla de citas): tramos de tinta horizontales o verticales de `largo` px o más con papel a 6 px
 * de cada lado. Ninguna letra tiene un trazo así; un renglón de texto borroso puede formar un
 * tramo largo, pero no tiene papel arriba y abajo, así que se respeta.
 */
export function quitarLineasLargas(g: Gris, largo: number): Gris {
  const { ancho, alto } = g;
  const datos = g.datos.slice();
  // Umbral alto: tras enderezar, las líneas de 1–2 px quedan grises por el suavizado.
  const tinta = (v: number) => v < 185;
  const LADO = 6;
  const papelAlLado = (indices: (k: number) => number, n: number, desde: number) => {
    let papel = 0;
    for (let k = 0; k < n; k++) if (!tinta(g.datos[indices(desde + k)])) papel++;
    return papel >= n * 0.7;
  };
  for (let y = LADO; y < alto - LADO; y++) {
    let inicio = -1;
    for (let x = 0; x <= ancho; x++) {
      const t = x < ancho && tinta(g.datos[y * ancho + x]);
      if (t && inicio < 0) inicio = x;
      if (!t && inicio >= 0) {
        const n = x - inicio;
        if (
          n >= largo &&
          papelAlLado((k) => (y - LADO) * ancho + k, n, inicio) &&
          papelAlLado((k) => (y + LADO) * ancho + k, n, inicio)
        )
          datos.fill(255, y * ancho + inicio, y * ancho + x);
        inicio = -1;
      }
    }
  }
  for (let x = LADO; x < ancho - LADO; x++) {
    let inicio = -1;
    for (let y = 0; y <= alto; y++) {
      const t = y < alto && tinta(g.datos[y * ancho + x]);
      if (t && inicio < 0) inicio = y;
      if (!t && inicio >= 0) {
        const n = y - inicio;
        if (
          n >= largo &&
          papelAlLado((k) => k * ancho + x - LADO, n, inicio) &&
          papelAlLado((k) => k * ancho + x + LADO, n, inicio)
        )
          for (let k = inicio; k < y; k++) datos[k * ancho + x] = 255;
        inicio = -1;
      }
    }
  }
  return { ancho, alto, datos };
}

/**
 * Si una zona salió demasiado alta (la caja de la palabra se estiró hasta un borde del recuadro),
 * la recorta a la franja horizontal con más tinta de altura `alturaTexto`, más medio renglón de
 * aire arriba y abajo. Las filas que son línea del formulario no cuentan como tinta.
 */
export function ajustarRenglon(g: Gris, r: Rect, alturaTexto: number): Rect {
  const ventana = Math.max(4, Math.round(alturaTexto));
  if (r.alto <= ventana * 2.2) return r;
  const filas = new Float64Array(r.alto);
  for (let y = 0; y < r.alto; y++) {
    let n = 0;
    for (let x = 0; x < r.ancho; x++) if (g.datos[(r.y + y) * g.ancho + r.x + x] < 128) n++;
    filas[y] = n > r.ancho * 0.6 ? 0 : n;
  }
  let mejor = 0;
  let suma = 0;
  let mejorSuma = -1;
  for (let y = 0; y < r.alto; y++) {
    suma += filas[y];
    if (y >= ventana) suma -= filas[y - ventana];
    if (y >= ventana - 1 && suma > mejorSuma) {
      mejorSuma = suma;
      mejor = y - ventana + 1;
    }
  }
  const aire = Math.round(ventana * 0.5);
  const y0 = Math.max(r.y, r.y + mejor - aire);
  const y1 = Math.min(r.y + r.alto, r.y + mejor + ventana + aire);
  return { x: r.x, y: y0, ancho: r.ancho, alto: y1 - y0 };
}
