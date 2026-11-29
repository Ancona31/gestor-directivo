/**
 * Proveedor POR OMISIÓN: OCR clásico (Tesseract.js, WebAssembly) en el navegador del usuario.
 * La foto no sale del dispositivo: sin red (salvo bajar los archivos del lector la primera
 * vez, desde este mismo sitio), sin clave y sin costo por lectura.
 *
 * Pasos:
 *   1. Preprocesar (imagen.ts): grises, iluminación pareja (sombra, contraluz) y enderezar.
 *   2. Primera pasada sobre la hoja para ubicar los rótulos impresos (zonas.ts).
 *   3. Releer cada zona de valor por separado, ampliada, con la lista blanca de caracteres del
 *      campo; cada carácter con confianza baja se entrega como "?".
 *   4. Detectar qué estorba en cada zona: tinta de color (sello), desenfoque, borde de la foto.
 * La normalización, el Luhn, las comprobaciones con la CURP y la confianza final son las mismas
 * para todos los proveedores (procesar.ts).
 *
 * Solo navegador: usa canvas, createImageBitmap y Web Workers. Tesseract.js se importa de forma
 * diferida (no pesa en la página hasta que se toca "Tomar foto").
 */
import type { Worker as WorkerTesseract } from "tesseract.js";
import type { FotoCartilla, LectorCartilla, OpcionesLectura } from "../proveedor";
import { ErrorLector } from "../proveedor";
import type { LecturaCruda, NombreRenglon, Obstruccion, RenglonLeido } from "../tipos";
import {
  acotar,
  ajustarRenglon,
  estimarInclinacion,
  quitarLineas,
  quitarLineasLargas,
  recortar,
  fraccionColor,
  grisDeRgba,
  nitidez,
  normalizarIluminacion,
  type Gris,
} from "./imagen";
import { validarAgregado } from "@/lib/dominio/agregado";
import { comprobarVerificadorNss, datosDeCurp } from "../comprobar";
import { normalizarAgregadoLeido, normalizarNssLeido } from "../normalizar";
import { RECURSOS_OCR, urlOcr } from "./recursos";
import {
  LISTA_BLANCA,
  buscarRotulos,
  cuantosRotulos,
  zonasDeValores,
  type NombreZona,
  type PalabraOcr,
} from "./zonas";

/** Confianza mínima (0–100) de Tesseract para aceptar un carácter; debajo va "?". */
export const CONFIANZA_MINIMA_CARACTER = 55;
/** Tinta de color en la zona a partir de la cual se considera que hay un sello encima. */
export const FRACCION_SELLO = 0.012;
/** Nitidez (gradiente de borde) debajo de la cual la zona se considera borrosa. */
export const NITIDEZ_MINIMA = 150;
/** Lado mayor de trabajo: la foto comprimida ya llega a ≤ 1600 px. */
const LADO_MAXIMO = 1600;
/** Altura objetivo (px) de la zona ampliada para la segunda lectura. */
const ALTURA_ZONA = 64;

export type Progreso = (estado: "preparando" | "leyendo", fraccion: number) => void;

export interface Tiempos {
  preparar: number;
  preprocesar: number;
  primeraPasada: number;
  zonas: number;
  total: number;
}

let workerPrometido: Promise<WorkerTesseract> | null = null;
let alProgresar: Progreso | null = null;

/**
 * Crea (una vez) el worker de Tesseract con los archivos de este sitio. Se puede llamar antes
 * de tener la foto (al tocar "Tomar foto") para que la descarga corra mientras se fotografía.
 */
export function precargarLectorLocal(): Promise<WorkerTesseract> {
  if (!workerPrometido) {
    workerPrometido = (async () => {
      const { createWorker, OEM } = await import("tesseract.js");
      return createWorker("spa", OEM.LSTM_ONLY, {
        workerPath: urlOcr(RECURSOS_OCR.worker),
        corePath: urlOcr(RECURSOS_OCR.nucleo),
        langPath: urlOcr(RECURSOS_OCR.idioma),
        gzip: true,
        // Sin IndexedDB: el modelo lo guarda el service worker junto con los demás estáticos.
        cacheMethod: "none",
        logger: (m: { status: string; progress: number }) => {
          if (!alProgresar) return;
          if (m.status === "recognizing text") alProgresar("leyendo", m.progress);
          else alProgresar("preparando", m.progress);
        },
      });
    })().catch((e) => {
      workerPrometido = null;
      throw e;
    });
  }
  return workerPrometido;
}

/** Libera el worker (al salir de la pantalla). */
export async function liberarLectorLocal(): Promise<void> {
  const w = workerPrometido;
  workerPrometido = null;
  if (w) await (await w).terminate().catch(() => undefined);
}

function lienzo(ancho: number, alto: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = ancho;
  c.height = alto;
  return c;
}

function contexto(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new ErrorLector("foto_invalida", "El navegador no permite procesar la foto.");
  return ctx;
}

/** Grises → canvas (para pasárselo a Tesseract); ampliado y con margen blanco si `escala`. */
function lienzoDeGris(g: Gris, escala = 1): HTMLCanvasElement {
  const base = lienzo(g.ancho, g.alto);
  const img = new ImageData(g.ancho, g.alto);
  for (let k = 0, i = 0; k < g.datos.length; k++, i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g.datos[k];
    img.data[i + 3] = 255;
  }
  contexto(base).putImageData(img, 0, 0);
  if (escala === 1) return base;
  // Tesseract lee mejor una línea con aire alrededor y letras de ~40 px.
  const margen = 12;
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

interface PalabraTesseract {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  symbols?: { text: string; confidence: number }[];
}

function palabrasDe(data: {
  blocks: { paragraphs: { lines: { words: PalabraTesseract[] }[] }[] }[] | null;
}): PalabraTesseract[] {
  return (data.blocks ?? []).flatMap((b) =>
    b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)),
  );
}

export interface TextoZona {
  /** Con "?" donde la confianza del carácter es baja. */
  texto: string;
  /** Lo que Tesseract propuso, sin marcar dudas (solo para confirmarlo con el verificador). */
  crudo: string;
  /** Caracteres de dato (letra o dígito) con confianza baja. Los separadores no cuentan. */
  dudas: number;
}

/** Texto de una zona con "?" donde la confianza de una letra o dígito es baja. */
export function textoConDudas(
  palabras: PalabraTesseract[],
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
function nssConfirmadoPorVerificador(crudo: string): boolean {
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

const ILEGIBLE: RenglonLeido = { texto: null, estado: "ilegible", obstruccion: "ninguna" };

export interface OpcionesLectorLocal {
  /** Para la pantalla "Leyendo…" (descarga del lector la primera vez, avance de lectura). */
  alProgresar?: Progreso;
  /** Tiempos de cada paso (para medir). */
  alTerminar?: (tiempos: Tiempos) => void;
}

export function crearLectorLocal(opciones: OpcionesLectorLocal = {}): LectorCartilla {
  return {
    nombre: "local",
    async leer(foto: FotoCartilla, { senal }: OpcionesLectura = {}): Promise<LecturaCruda> {
      const t0 = performance.now();
      alProgresar = opciones.alProgresar ?? null;
      const cancelar = () => {
        if (senal?.aborted) throw new ErrorLector("tiempo_agotado", "Lectura cancelada.");
      };
      try {
        const worker = await precargarLectorLocal();
        const t1 = performance.now();
        cancelar();

        // ── 1. Preprocesar ───────────────────────────────────────────────────
        const mapa = await createImageBitmap(
          new Blob([foto.bytes as BlobPart], { type: foto.mime }),
          {
            imageOrientation: "from-image",
          },
        );
        const escala = Math.min(1, LADO_MAXIMO / Math.max(mapa.width, mapa.height));
        const ancho = Math.round(mapa.width * escala);
        const alto = Math.round(mapa.height * escala);
        const original = lienzo(ancho, alto);
        contexto(original).drawImage(mapa, 0, 0, ancho, alto);
        mapa.close();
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
        const t2 = performance.now();
        cancelar();

        // ── 2. Primera pasada: rótulos ───────────────────────────────────────
        await worker.setParameters({
          tessedit_pageseg_mode: "11" as never, // texto disperso: hoja con recuadros
          tessedit_char_whitelist: "",
        });
        const sinLineas = quitarLineasLargas(
          gris,
          Math.max(40, Math.round(Math.max(ancho, alto) * 0.04)),
        );
        const { data } = await worker.recognize(lienzoDeGris(sinLineas), {}, { blocks: true });
        const palabras: PalabraOcr[] = palabrasDe(data as never).map((w) => ({
          texto: w.text,
          confianza: w.confidence,
          ...w.bbox,
        }));
        const rotulos = buscarRotulos(palabras);
        // Altura típica de un valor: la palabra confiable más alta "normal" (percentil 90 de las
        // palabras con 2+ letras o dígitos); los valores van en letra más grande que los rótulos.
        const alturas = palabras
          .filter((p) => p.confianza >= 80 && (p.texto.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2)
          .map((p) => p.y1 - p.y0)
          .sort((a, b) => a - b);
        const alturaValor = alturas.length ? alturas[Math.floor(alturas.length * 0.9)] : 24;
        const zonas = zonasDeValores(palabras, rotulos, ancho);
        const t3 = performance.now();
        cancelar();

        // ── 3. Segunda pasada: cada zona con su lista blanca ─────────────────
        const leer = async (nombre: NombreZona): Promise<RenglonLeido> => {
          const z = zonas[nombre];
          if (!z) return ILEGIBLE;
          const acotado = acotar(z.rect, ancho, alto);
          if (!acotado) return { texto: null, estado: "ilegible", obstruccion: "recorte" };
          const rect = ajustarRenglon(gris, acotado, alturaValor);
          const casillas = nombre === "edad" || nombre === "anio";
          await worker.setParameters({
            tessedit_pageseg_mode: "7" as never, // una línea
            tessedit_char_whitelist: LISTA_BLANCA[nombre],
          });
          const recorte = quitarLineas(recortar(gris, rect), { columnas: casillas });
          const ampliar = Math.min(3, Math.max(1, ALTURA_ZONA / rect.alto));
          const { data: d } = await worker.recognize(
            lienzoDeGris(recorte, ampliar),
            {},
            {
              blocks: true,
            },
          );
          const leido = textoConDudas(palabrasDe(d as never));
          let { texto, dudas } = leido;
          // NSS con UN dígito de confianza baja: si lo propuesto cumple el verificador (Luhn
          // detecta todo error de un solo dígito), la lectura queda confirmada.
          if (nombre === "nss" && dudas === 1 && nssConfirmadoPorVerificador(leido.crudo)) {
            texto = leido.crudo;
            dudas = 0;
          }
          // Si la segunda lectura no cumple la comprobación propia del campo y la primera pasada
          // sí (Luhn del NSS, forma del agregado, verificador de la CURP), vale la primera: la
          // comprobación es la que decide, no cuál lectura "parece" mejor.
          const valida = VALIDA_POR_SI_MISMA[nombre];
          if (valida && !valida(texto) && valida(z.textoPrevio)) {
            texto = z.textoPrevio;
            dudas = 0;
          }
          // Casillas: si la segunda lectura no dio los dígitos esperados, los de la primera
          // pasada (sin las rayas de las casillas). Solo son datos de comprobación.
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
        const t4 = performance.now();

        const confianzaMedia =
          palabras.reduce((s, p) => s + p.confianza, 0) / Math.max(1, palabras.length);
        opciones.alTerminar?.({
          preparar: t1 - t0,
          preprocesar: t2 - t1,
          primeraPasada: t3 - t2,
          zonas: t4 - t3,
          total: t4 - t0,
        });
        return {
          // Rótulos impresos más valores con la forma de NSS o agregado: con 3, es cartilla.
          es_cartilla:
            cuantosRotulos(rotulos) +
              Object.values(zonas).filter((z) => z?.origen === "forma").length >=
            3,
          calidad: confianzaMedia >= 75 ? "buena" : confianzaMedia >= 55 ? "regular" : "mala",
          renglones,
        };
      } catch (e) {
        if (e instanceof ErrorLector) throw e;
        throw new ErrorLector("servicio", "El lector local no pudo procesar la foto.");
      } finally {
        alProgresar = null;
      }
    },
  };
}
