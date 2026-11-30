/**
 * Canal de lectura local, común a los motores de OCR que corren en el navegador (Tesseract.js y
 * PaddleOCR). El motor solo transcribe; todo lo demás es igual para los dos:
 *   1. Preprocesar (imagen.ts): grises, iluminación pareja (sombra, contraluz) y enderezar.
 *   2. Primera pasada del motor sobre la hoja para ubicar los rótulos impresos (zonas.ts).
 *   3. Releer cada zona de valor por separado con la lista blanca de caracteres del campo; cada
 *      carácter con confianza baja se entrega como "?".
 *   4. Detectar qué estorba en cada zona: tinta de color (sello), desenfoque, borde de la foto.
 * La normalización, el Luhn, las comprobaciones con la CURP y la confianza final son las de
 * procesar.ts, iguales para todos los proveedores.
 *
 * Solo navegador: usa canvas y createImageBitmap. La foto no sale del dispositivo.
 */
import { fotoOrientada } from "@/lib/archivos/comprimir";
import { validarAgregado } from "@/lib/dominio/agregado";
import { comprobarVerificadorNss, datosDeCurp } from "../comprobar";
import { normalizarAgregadoLeido, normalizarNssLeido } from "../normalizar";
import type { FotoCartilla } from "../proveedor";
import { ErrorLector } from "../proveedor";
import type { LecturaCruda, NombreRenglon, Obstruccion, RenglonLeido } from "../tipos";
import {
  acotar,
  ajustarRenglon,
  estimarInclinacion,
  fraccionColor,
  grisDeRgba,
  nitidez,
  normalizarIluminacion,
  quitarLineas,
  quitarLineasLargas,
  recortar,
  type Gris,
} from "./imagen";
import {
  LISTA_BLANCA,
  buscarRotulos,
  cuantosRotulos,
  separarRotulosPegados,
  zonasDeValores,
  type NombreZona,
  type PalabraOcr,
} from "./zonas";

/** Confianza mínima (0–100) para aceptar un carácter; debajo va "?". */
export const CONFIANZA_MINIMA_CARACTER = 55;
/** Tinta de color en la zona a partir de la cual se considera que hay un sello encima. */
export const FRACCION_SELLO = 0.012;
/** Nitidez (gradiente de borde) debajo de la cual la zona se considera borrosa. */
export const NITIDEZ_MINIMA = 150;
/** Lado mayor de trabajo: la foto comprimida ya llega a ≤ 1600 px. */
const LADO_MAXIMO = 1600;

/** Palabra que entrega un motor, con la confianza (0–100) de cada carácter si la tiene. */
export interface PalabraMotor {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  symbols?: { text: string; confidence: number }[];
}

/** Lo único que cambia entre Tesseract y PaddleOCR. */
export interface MotorOcr {
  readonly nombre: string;
  /** Primera pasada: toda la hoja (grises normalizados, sin líneas de recuadros). */
  hoja(g: Gris): Promise<PalabraMotor[]>;
  /** Un renglón recortado, leído como una sola línea con solo los caracteres permitidos. */
  renglon(g: Gris, listaBlanca: string): Promise<PalabraMotor[]>;
}

export interface Tiempos {
  preprocesar: number;
  primeraPasada: number;
  zonas: number;
  total: number;
}

export function lienzo(ancho: number, alto: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = ancho;
  c.height = alto;
  return c;
}

export function contexto(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new ErrorLector("foto_invalida", "El navegador no permite procesar la foto.");
  return ctx;
}

/** Grises → canvas; ampliado y con margen blanco si `escala` ≠ 1. */
export function lienzoDeGris(g: Gris, escala = 1, margen = 12): HTMLCanvasElement {
  const base = lienzo(g.ancho, g.alto);
  const img = new ImageData(g.ancho, g.alto);
  for (let k = 0, i = 0; k < g.datos.length; k++, i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g.datos[k];
    img.data[i + 3] = 255;
  }
  contexto(base).putImageData(img, 0, 0);
  if (escala === 1 && margen === 0) return base;
  const salida = lienzo(
    Math.round(g.ancho * escala) + margen * 2,
    Math.round(g.alto * escala) + margen * 2,
  );
  const ctx = contexto(salida);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, salida.width, salida.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(base, margen, margen, g.ancho * escala, g.alto * escala);
  return salida;
}

export interface TextoZona {
  /** Con "?" donde la confianza del carácter es baja. */
  texto: string;
  /** Lo que el motor propuso, sin marcar dudas (solo para confirmarlo con el verificador). */
  crudo: string;
  /** Caracteres de dato (letra o dígito) con confianza baja. Los separadores no cuentan. */
  dudas: number;
}

/** Texto de una zona con "?" donde la confianza de una letra o dígito es baja. */
export function textoConDudas(
  palabras: PalabraMotor[],
  minima = CONFIANZA_MINIMA_CARACTER,
): TextoZona {
  let dudas = 0;
  const partes = palabras.map((w) => {
    const simbolos = w.symbols?.length ? w.symbols : [{ text: w.text, confidence: w.confidence }];
    let texto = "";
    let crudo = "";
    for (const s of simbolos) {
      crudo += s.text;
      if (s.confidence >= minima || !/[\p{L}\p{N}]/u.test(s.text)) texto += s.text;
      else {
        dudas += [...s.text].length;
        texto += "?".repeat([...s.text].length);
      }
    }
    return { texto, crudo };
  });
  return {
    texto: partes
      .map((p) => p.texto)
      .join(" ")
      .trim(),
    crudo: partes
      .map((p) => p.crudo)
      .join(" ")
      .trim(),
    dudas,
  };
}

/** ¿Lo propuesto para el NSS (sin letras: lista blanca) cumple su dígito verificador? */
export function nssConfirmadoPorVerificador(crudo: string): boolean {
  const n = normalizarNssLeido(crudo);
  return (
    !n.corregido && !n.extrano && comprobarVerificadorNss(n.diez, n.verificador) === "coincide"
  );
}

/** Comprobación que un valor puede pasar por sí solo (sin otros campos). */
const VALIDA_POR_SI_MISMA: Partial<Record<NombreZona, (t: string) => boolean>> = {
  nss: (t) => nssConfirmadoPorVerificador(t),
  agregado: (t) => validarAgregado(normalizarAgregadoLeido(t).texto).valido,
  curp: (t) => datosDeCurp(t) !== null,
};

/** Texto para comparar dos lecturas: mayúsculas, sin signos, espacios simples. */
export function comparable(t: string): string {
  return t
    .toUpperCase()
    .replace(/[^\p{L}\p{N}?\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

const ILEGIBLE: RenglonLeido = { texto: null, estado: "ilegible", obstruccion: "ninguna" };

/** Foto → grises normalizados y enderezados, más su RGBA (para ver la tinta de los sellos). */
export async function prepararImagen(foto: FotoCartilla) {
  // Orientada como se ve (EXIF aplicado, nunca en espejo): ver archivos/orientacion.ts.
  const mapa = await fotoOrientada(new Blob([foto.bytes as BlobPart], { type: foto.mime }));
  const escala = Math.min(1, LADO_MAXIMO / Math.max(mapa.ancho, mapa.alto));
  const ancho = Math.round(mapa.ancho * escala);
  const alto = Math.round(mapa.alto * escala);
  const original = lienzo(ancho, alto);
  mapa.pintar(contexto(original), ancho, alto);
  mapa.cerrar();
  let rgba = contexto(original).getImageData(0, 0, ancho, alto).data;
  let gris = normalizarIluminacion(grisDeRgba(rgba, ancho, alto));
  const grados = estimarInclinacion(gris);
  if (Math.abs(grados) >= 0.3) {
    // Enderezar: girar al revés alrededor del centro; lo que queda fuera, color del papel.
    const derecho = lienzo(ancho, alto);
    const ctx = contexto(derecho);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, ancho, alto);
    ctx.translate(ancho / 2, alto / 2);
    ctx.rotate((-grados * Math.PI) / 180);
    ctx.drawImage(original, -ancho / 2, -alto / 2);
    rgba = ctx.getImageData(0, 0, ancho, alto).data;
    gris = normalizarIluminacion(grisDeRgba(rgba, ancho, alto));
  }
  return { ancho, alto, rgba, gris, grados };
}

/** Lee una cartilla con el motor dado. */
export async function leerConMotor(
  motor: MotorOcr,
  foto: FotoCartilla,
  senal?: AbortSignal,
): Promise<{ lectura: LecturaCruda; tiempos: Tiempos }> {
  const cancelar = () => {
    if (senal?.aborted) throw new ErrorLector("tiempo_agotado", "Lectura cancelada.");
  };
  const t0 = performance.now();
  const { ancho, alto, rgba, gris } = await prepararImagen(foto);
  const t1 = performance.now();
  cancelar();

  // ── Primera pasada: rótulos ─────────────────────────────────────────────────
  const sinLineas = quitarLineasLargas(
    gris,
    Math.max(40, Math.round(Math.max(ancho, alto) * 0.04)),
  );
  const palabras: PalabraOcr[] = separarRotulosPegados(
    (await motor.hoja(sinLineas)).map((w) => ({
      texto: w.text,
      confianza: w.confidence,
      ...w.bbox,
    })),
  );
  const rotulos = buscarRotulos(palabras);
  // Altura típica de un valor: percentil 90 de las palabras confiables con 2+ letras o dígitos;
  // los valores van en letra más grande que los rótulos.
  const alturas = palabras
    .filter((p) => p.confianza >= 80 && (p.texto.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2)
    .map((p) => p.y1 - p.y0)
    .sort((a, b) => a - b);
  const alturaValor = alturas.length ? alturas[Math.floor(alturas.length * 0.9)] : 24;
  const zonas = zonasDeValores(palabras, rotulos, ancho);
  const t2 = performance.now();
  cancelar();

  // ── Segunda pasada: cada zona con su lista blanca ───────────────────────────
  const leer = async (nombre: NombreZona): Promise<RenglonLeido> => {
    const z = zonas[nombre];
    if (!z) return ILEGIBLE;
    const acotado = acotar(z.rect, ancho, alto);
    if (!acotado) return { texto: null, estado: "ilegible", obstruccion: "recorte" };
    const rect = ajustarRenglon(gris, acotado, alturaValor);
    const casillas = nombre === "edad" || nombre === "anio";
    const recorte = quitarLineas(recortar(gris, rect), { columnas: casillas });
    const leido = textoConDudas(await motor.renglon(recorte, LISTA_BLANCA[nombre]));
    let { texto, dudas } = leido;
    // NSS con UN dígito de confianza baja: si lo propuesto cumple el verificador (Luhn detecta
    // todo error de un solo dígito), la lectura queda confirmada.
    if (nombre === "nss" && dudas === 1 && nssConfirmadoPorVerificador(leido.crudo)) {
      texto = leido.crudo;
      dudas = 0;
    }
    // Si la segunda lectura no cumple la comprobación propia del campo y la primera pasada sí
    // (Luhn del NSS, forma del agregado, verificador de la CURP), vale la primera: la
    // comprobación es la que decide, no cuál lectura "parece" mejor.
    const valida = VALIDA_POR_SI_MISMA[nombre];
    if (valida && !valida(texto) && valida(z.textoPrevio)) {
      texto = z.textoPrevio;
      dudas = 0;
    }
    // Nombre: no hay comprobación que lo confirme entero, así que se piden DOS lecturas
    // iguales (la de la hoja y la de la zona). Si no coinciden, queda dudoso; si la de la zona
    // salió con huecos y la de la hoja está completa, se prellena con la de la hoja (dudosa).
    if (nombre === "apellidos" || nombre === "nombres") {
      const previo = z.textoPrevio.trim();
      if (previo && comparable(previo) !== comparable(texto)) {
        if (dudas > 0 && !previo.includes("?")) texto = previo;
        dudas = Math.max(dudas, 1);
      }
    }
    // Casillas: si la segunda lectura no dio los dígitos esperados, los de la primera pasada
    // (sin las rayas de las casillas). Solo son datos de comprobación.
    if (casillas) {
      const esperados = nombre === "edad" ? [3] : [4, 2];
      const digitos = texto.replace(/\D/g, "");
      const previos = z.textoPrevio.replace(/\D/g, "");
      if (!esperados.includes(digitos.length) && esperados.includes(previos.length)) {
        texto = previos;
        dudas = 0;
      }
    }
    const recortada =
      z.rect.x < 0 ||
      z.rect.y < 0 ||
      z.rect.x + z.rect.ancho > ancho ||
      z.rect.y + z.rect.alto > alto;
    const color = fraccionColor(rgba, ancho, alto, rect);
    const nitido = nitidez(gris, rect);
    let obstruccion: Obstruccion = "ninguna";
    if (color > FRACCION_SELLO) obstruccion = "sello";
    else if (recortada) obstruccion = "recorte";
    else if (nitido < NITIDEZ_MINIMA) obstruccion = "borroso";
    if (!texto.replace(/[?\s-]/g, "")) {
      return { texto: texto || null, estado: "ilegible", obstruccion };
    }
    return { texto, estado: dudas > 0 ? "parcial" : "legible", obstruccion };
  };

  const renglones: Record<NombreRenglon, RenglonLeido> = {
    nss: await leer("nss"),
    agregado: await leer("agregado"),
    apellidos: await leer("apellidos"),
    nombres: await leer("nombres"),
    curp: await leer("curp"),
    edad: await leer("edad"),
    // Día y mes no se usan en ninguna comprobación (el agregado solo trae el año).
    nacimiento_dia: ILEGIBLE,
    nacimiento_mes: ILEGIBLE,
    nacimiento_anio: await leer("anio"),
  };
  const t3 = performance.now();

  const confianzaMedia =
    palabras.reduce((s, p) => s + p.confianza, 0) / Math.max(1, palabras.length);
  return {
    lectura: {
      // Rótulos impresos más valores con la forma de NSS o agregado: con 3, es cartilla.
      es_cartilla:
        cuantosRotulos(rotulos) +
          Object.values(zonas).filter((z) => z?.origen === "forma").length >=
        3,
      calidad: confianzaMedia >= 75 ? "buena" : confianzaMedia >= 55 ? "regular" : "mala",
      renglones,
    },
    tiempos: { preprocesar: t1 - t0, primeraPasada: t2 - t1, zonas: t3 - t2, total: t3 - t0 },
  };
}
