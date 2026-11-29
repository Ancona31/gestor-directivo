/**
 * Pre y posproceso de PP-OCRv5 (detección DB + reconocimiento CTC), en TypeScript puro para
 * probarlo con Vitest. Sigue la configuración publicada con los modelos (inference.yml):
 *   detección: lado mayor 960, múltiplo de 32, normalización ImageNet en orden BGR; mapa de
 *     probabilidad → umbral 0.3, caja con promedio ≥ 0.6, "unclip" 1.5.
 *   reconocimiento: alto 48, (x/255 − 0.5)/0.5; salida [T, 838] = blanco + 836 caracteres del
 *     diccionario latino + espacio; decodificación CTC voraz.
 * La hoja ya llega enderezada (canal.ts), así que las cajas se toman alineadas a los ejes.
 */
import type { Gris } from "../imagen";
import type { PalabraMotor } from "../canal";

export const LADO_DETECCION = 960;
export const ALTO_RECONOCIMIENTO = 48;
/** Cada paso de la salida CTC cubre 8 px del renglón de entrada (PP-OCRv5 rec). */
export const PASO_CTC = 8;

const MEDIA = [0.406, 0.456, 0.485]; // B, G, R (la imagen se decodifica BGR)
const DESVIACION = [0.225, 0.224, 0.229];

export interface Tensor {
  datos: Float32Array;
  dims: number[];
}

/** Dimensiones de entrada de la detección: lado mayor ≤ 960, múltiplos de 32. */
export function dimensionesDeteccion(ancho: number, alto: number): { ancho: number; alto: number } {
  const escala = Math.min(1, LADO_DETECCION / Math.max(ancho, alto));
  const a = (v: number) => Math.max(32, Math.round((v * escala) / 32) * 32);
  return { ancho: a(ancho), alto: a(alto) };
}

/** Escala bilineal de grises (sin canvas). */
export function escalar(g: Gris, ancho: number, alto: number): Gris {
  const datos = new Uint8Array(ancho * alto);
  const sx = g.ancho / ancho;
  const sy = g.alto / alto;
  for (let y = 0; y < alto; y++) {
    const fy = Math.max(0, (y + 0.5) * sy - 0.5);
    const y0 = Math.min(g.alto - 1, Math.floor(fy));
    const y1 = Math.min(g.alto - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < ancho; x++) {
      const fx = Math.max(0, (x + 0.5) * sx - 0.5);
      const x0 = Math.min(g.ancho - 1, Math.floor(fx));
      const x1 = Math.min(g.ancho - 1, x0 + 1);
      const tx = fx - x0;
      const v =
        (g.datos[y0 * g.ancho + x0] * (1 - tx) + g.datos[y0 * g.ancho + x1] * tx) * (1 - ty) +
        (g.datos[y1 * g.ancho + x0] * (1 - tx) + g.datos[y1 * g.ancho + x1] * tx) * ty;
      datos[y * ancho + x] = v;
    }
  }
  return { ancho, alto, datos };
}

/** Tensor [1, 3, H, W] de detección desde grises (los tres canales iguales). */
export function tensorDeteccion(g: Gris): Tensor {
  const { ancho, alto } = dimensionesDeteccion(g.ancho, g.alto);
  const e = escalar(g, ancho, alto);
  const plano = ancho * alto;
  const datos = new Float32Array(plano * 3);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < plano; i++) {
      datos[c * plano + i] = (e.datos[i] / 255 - MEDIA[c]) / DESVIACION[c];
    }
  }
  return { datos, dims: [1, 3, alto, ancho] };
}

export interface Caja {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  puntaje: number;
}

/**
 * Cajas de texto desde el mapa de probabilidad (DBPostProcess, alineadas a los ejes): umbral,
 * componentes conexos, promedio de probabilidad y expansión "unclip" (d = área·r / perímetro).
 */
export function cajasDeMapa(
  mapa: Float32Array,
  ancho: number,
  alto: number,
  { umbral = 0.3, umbralCaja = 0.6, unclip = 1.5, ladoMinimo = 3 } = {},
): Caja[] {
  const visto = new Uint8Array(ancho * alto);
  const cajas: Caja[] = [];
  const pila: number[] = [];
  for (let inicio = 0; inicio < mapa.length; inicio++) {
    if (visto[inicio] || mapa[inicio] < umbral) continue;
    let x0 = ancho;
    let y0 = alto;
    let x1 = 0;
    let y1 = 0;
    let suma = 0;
    let n = 0;
    pila.push(inicio);
    visto[inicio] = 1;
    while (pila.length) {
      const i = pila.pop()!;
      const x = i % ancho;
      const y = (i - x) / ancho;
      suma += mapa[i];
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const vecinos = [
        x > 0 ? i - 1 : -1,
        x < ancho - 1 ? i + 1 : -1,
        y > 0 ? i - ancho : -1,
        y < alto - 1 ? i + ancho : -1,
      ];
      for (const v of vecinos) {
        if (v >= 0 && !visto[v] && mapa[v] >= umbral) {
          visto[v] = 1;
          pila.push(v);
        }
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (Math.min(w, h) < ladoMinimo) continue;
    const puntaje = suma / n;
    if (puntaje < umbralCaja) continue;
    const d = (w * h * unclip) / (2 * (w + h));
    cajas.push({
      x0: Math.max(0, x0 - d),
      y0: Math.max(0, y0 - d),
      x1: Math.min(ancho, x1 + 1 + d),
      y1: Math.min(alto, y1 + 1 + d),
      puntaje,
    });
  }
  // Orden de lectura: renglón por renglón, de izquierda a derecha.
  return cajas.sort((a, b) =>
    Math.abs(a.y0 - b.y0) < Math.min(a.y1 - a.y0, b.y1 - b.y0) * 0.5 ? a.x0 - b.x0 : a.y0 - b.y0,
  );
}

/** Ancho de entrada de reconocimiento para un recorte (alto 48, proporción conservada). */
export function anchoReconocimiento(ancho: number, alto: number, maximo = 2400): number {
  const w = Math.round((ALTO_RECONOCIMIENTO * ancho) / Math.max(1, alto));
  return Math.max(PASO_CTC * 4, Math.min(maximo, Math.ceil(w / PASO_CTC) * PASO_CTC));
}

/**
 * Lote de reconocimiento [n, 3, 48, W] (W = el más ancho; el resto se rellena con 0, que es gris
 * medio tras normalizar, como hace PaddleOCR).
 */
export function tensorReconocimiento(recortes: Gris[]): { tensor: Tensor; anchos: number[] } {
  const anchos = recortes.map((g) => anchoReconocimiento(g.ancho, g.alto));
  const W = Math.max(...anchos);
  const H = ALTO_RECONOCIMIENTO;
  const datos = new Float32Array(recortes.length * 3 * H * W);
  recortes.forEach((g, k) => {
    const e = escalar(g, anchos[k], H);
    const base = k * 3 * H * W;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < anchos[k]; x++) {
        const v = (e.datos[y * anchos[k] + x] / 255 - 0.5) / 0.5;
        for (let c = 0; c < 3; c++) datos[base + c * H * W + y * W + x] = v;
      }
    }
  });
  return { tensor: { datos, dims: [recortes.length, 3, H, W] }, anchos };
}

export interface CaracterCtc {
  texto: string;
  /** 0–1: probabilidad máxima del carácter en sus pasos. */
  confianza: number;
  /** Primer y último paso CTC del carácter. */
  desde: number;
  hasta: number;
}

/**
 * Decodificación CTC voraz de una fila [T, C] (probabilidades). `permitidos`: índices que se
 * pueden emitir (lista blanca); el blanco (0) siempre. Repetidos consecutivos se juntan.
 */
export function decodificarCtc(
  probs: Float32Array,
  pasos: number,
  clases: number,
  diccionario: readonly string[],
  permitidos?: Set<number>,
): CaracterCtc[] {
  const salida: CaracterCtc[] = [];
  let previo = 0;
  for (let t = 0; t < pasos; t++) {
    let mejor = 0;
    let mejorP = probs[t * clases];
    for (let c = 1; c < clases; c++) {
      if (permitidos && !permitidos.has(c)) continue;
      const p = probs[t * clases + c];
      if (p > mejorP) {
        mejorP = p;
        mejor = c;
      }
    }
    if (mejor !== 0 && mejor === previo) {
      const ultimo = salida[salida.length - 1];
      ultimo.hasta = t;
      ultimo.confianza = Math.max(ultimo.confianza, mejorP);
    } else if (mejor !== 0) {
      salida.push({ texto: caracterDe(mejor, diccionario), confianza: mejorP, desde: t, hasta: t });
    }
    previo = mejor;
  }
  return salida;
}

/**
 * El modelo a veces no emite el espacio entre palabras cuando la letra es monoespaciada y
 * separada ("PRUEBA FICTICIO" → "PRUEBAFICTICIO"). Se inserta un espacio donde el salto entre
 * dos caracteres seguidos (en pasos CTC) es claramente mayor que el paso típico del renglón:
 * más de 1.7 veces la mediana. Es geometría, no adivinanza de letras.
 */
export function insertarEspacios(caracteres: CaracterCtc[]): CaracterCtc[] {
  const sinEspacios = caracteres.filter((c) => c.texto !== " ");
  if (sinEspacios.length < 4) return caracteres;
  const centro = (c: CaracterCtc) => (c.desde + c.hasta) / 2;
  const saltos = sinEspacios.slice(1).map((c, i) => centro(c) - centro(sinEspacios[i]));
  const mediana = [...saltos].sort((a, b) => a - b)[Math.floor(saltos.length / 2)];
  if (!(mediana > 0)) return caracteres;
  const salida: CaracterCtc[] = [];
  for (let i = 0; i < caracteres.length; i++) {
    const c = caracteres[i];
    const previo = salida[salida.length - 1];
    if (
      previo &&
      previo.texto !== " " &&
      c.texto !== " " &&
      centro(c) - centro(previo) > mediana * 1.7
    ) {
      salida.push({
        texto: " ",
        confianza: Math.min(previo.confianza, c.confianza),
        desde: previo.hasta,
        hasta: c.desde,
      });
    }
    salida.push(c);
  }
  return salida;
}

/** Índice CTC → carácter: 1..N es el diccionario; N+1 es el espacio. */
export function caracterDe(indice: number, diccionario: readonly string[]): string {
  return indice <= diccionario.length ? diccionario[indice - 1] : " ";
}

/** Índices permitidos para una lista blanca (más el espacio si la lista lo trae). */
export function indicesPermitidos(
  listaBlanca: string,
  diccionario: readonly string[],
): Set<number> {
  const s = new Set<number>([0]);
  const pedidos = new Set([...listaBlanca]);
  if (pedidos.has(" ")) s.add(diccionario.length + 1);
  // El diccionario publicado repite algunos caracteres: se permiten todos sus índices.
  diccionario.forEach((ch, i) => {
    if (pedidos.has(ch)) s.add(i + 1);
  });
  return s;
}

/**
 * Renglón reconocido → palabras con caja (en coordenadas de la hoja) y confianza por carácter
 * (0–100), como las entrega Tesseract. La posición de cada carácter sale de su paso CTC.
 */
export function palabrasDeRenglon(
  caracteres: CaracterCtc[],
  caja: { x0: number; y0: number; x1: number; y1: number },
  anchoEntrada: number,
): PalabraMotor[] {
  const escalaX = (caja.x1 - caja.x0) / anchoEntrada;
  const xDe = (paso: number) => caja.x0 + paso * PASO_CTC * escalaX;
  const palabras: PalabraMotor[] = [];
  let actual: CaracterCtc[] = [];
  const cerrar = () => {
    if (!actual.length) return;
    const texto = actual.map((c) => c.texto).join("");
    palabras.push({
      text: texto,
      confidence: Math.min(...actual.map((c) => c.confianza)) * 100,
      bbox: {
        x0: Math.max(caja.x0, xDe(actual[0].desde) - PASO_CTC * escalaX),
        y0: caja.y0,
        x1: Math.min(caja.x1, xDe(actual[actual.length - 1].hasta + 1) + PASO_CTC * escalaX),
        y1: caja.y1,
      },
      symbols: actual.map((c) => ({ text: c.texto, confidence: c.confianza * 100 })),
    });
    actual = [];
  };
  for (const c of caracteres) {
    if (c.texto === " ") cerrar();
    else actual.push(c);
  }
  cerrar();
  return palabras;
}
