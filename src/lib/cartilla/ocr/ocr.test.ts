import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ajustarRenglon,
  estimarInclinacion,
  fraccionColor,
  normalizarIluminacion,
  quitarLineas,
  quitarLineasLargas,
  type Gris,
} from "./imagen";
import { VERSION_OCR } from "./recursos";
import {
  buscarRotulos,
  distancia,
  plano,
  separarRotulosPegados,
  zonasDeValores,
  type PalabraOcr,
} from "./zonas";
import { comparable } from "./canal";

function lienzo(ancho: number, alto: number, fondo = 255): Gris {
  return { ancho, alto, datos: new Uint8Array(ancho * alto).fill(fondo) };
}
function rect(g: Gris, x: number, y: number, w: number, h: number, v = 0) {
  for (let j = y; j < y + h; j++) g.datos.fill(v, j * g.ancho + x, j * g.ancho + x + w);
}

describe("imagen", () => {
  it("normalizarIluminacion: la sombra en media hoja no cambia el papel ni la tinta", () => {
    const g = lienzo(200, 100);
    for (let y = 0; y < 100; y++) for (let x = 100; x < 200; x++) g.datos[y * 200 + x] = 120;
    rect(g, 20, 40, 30, 4, 0);
    rect(g, 140, 40, 30, 4, 50); // tinta en la sombra
    const n = normalizarIluminacion(g);
    expect(n.datos[10 * 200 + 10]).toBeGreaterThan(230);
    expect(n.datos[10 * 200 + 190]).toBeGreaterThan(200);
    expect(n.datos[41 * 200 + 150]).toBeLessThan(140);
  });

  it("estimarInclinacion: renglones girados se detectan en grados", () => {
    const g = lienzo(600, 400);
    const grados = 4;
    const t = Math.tan((grados * Math.PI) / 180);
    for (let renglon = 0; renglon < 8; renglon++) {
      for (let x = 50; x < 550; x++) {
        if (x % 9 < 6) {
          const y = Math.round(60 + renglon * 35 + (x - 300) * t);
          rect(g, x, y, 1, 5, 0);
        }
      }
    }
    expect(Math.abs(estimarInclinacion(g) - grados)).toBeLessThanOrEqual(0.3);
  });

  it("fraccionColor: cuenta tinta azul o morada, no sombras cálidas ni gris", () => {
    const rgba = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 100; i++) rgba.set([180, 170, 150, 255], i * 4); // papel en sombra cálida
    for (let i = 0; i < 10; i++) rgba.set([140, 130, 200, 255], i * 4); // trazo de sello
    expect(fraccionColor(rgba, 10, 10, { x: 0, y: 0, ancho: 10, alto: 10 })).toBeCloseTo(0.1);
  });

  it("quitarLineas: borra el borde de las casillas y respeta los dígitos", () => {
    const g = lienzo(60, 30);
    rect(g, 0, 2, 60, 2); // borde superior
    rect(g, 10, 0, 2, 30); // pared de casilla
    rect(g, 25, 10, 2, 10); // trazo de un "1"
    const s = quitarLineas(g, { columnas: true });
    expect(s.datos[2 * 60 + 40]).toBe(255);
    expect(s.datos[15 * 60 + 10]).toBe(255);
    expect(s.datos[15 * 60 + 25]).toBe(0);
  });

  it("quitarLineasLargas: borra recuadros delgados, no un renglón grueso de texto", () => {
    const g = lienzo(300, 80);
    rect(g, 10, 10, 280, 2); // borde
    rect(g, 10, 40, 200, 14); // renglón de texto borroso (bloque grueso)
    const s = quitarLineasLargas(g, 60);
    expect(s.datos[10 * 300 + 100]).toBe(255);
    expect(s.datos[46 * 300 + 100]).toBe(0);
  });

  it("ajustarRenglon: una zona estirada se recorta a la franja con tinta", () => {
    const g = lienzo(100, 120);
    for (let x = 10; x < 90; x += 4) rect(g, x, 70, 2, 16); // letras, no una barra
    const r = ajustarRenglon(g, { x: 0, y: 0, ancho: 100, alto: 120 }, 18);
    expect(r.y).toBeGreaterThan(50);
    expect(r.y + r.alto).toBeLessThan(110);
  });
});

const p = (texto: string, x0: number, y0: number, x1: number, y1: number, confianza = 95) => ({
  texto,
  confianza,
  x0,
  y0,
  x1,
  y1,
});

/** Palabras como las daría la primera pasada sobre una cartilla de prueba. */
const HOJA: PalabraOcr[] = [
  p("No.", 145, 170, 170, 183),
  p("SEG", 180, 170, 210, 183),
  p("SOCIAL:", 215, 170, 287, 183),
  p("AGREGADO", 435, 170, 530, 183),
  p("MEDICO", 539, 170, 606, 183),
  p("9900000012", 146, 192, 322, 212),
  p("-", 332, 201, 340, 204),
  p("7", 362, 192, 375, 212),
  p("1M1990OR", 437, 192, 588, 212),
  p("IDENTIFICACIÓN", 145, 280, 300, 293),
  p("NOMBRE:", 145, 319, 225, 331),
  p("PRUEBA", 249, 312, 350, 332),
  p("FICTICIO", 366, 312, 507, 332),
  p("PACIENTE", 249, 348, 385, 368),
  p("UNIDAD", 145, 393, 220, 405),
  p("CURP:", 145, 521, 197, 533),
  p("PUFP900315HYNRCC08", 220, 514, 528, 535),
  p("EDAD:", 554, 521, 606, 533),
  p("0", 650, 514, 664, 534),
  p("2", 696, 514, 710, 534),
  p("1", 742, 514, 756, 534),
  p("DIA", 166, 657, 198, 670),
  p("MES", 254, 657, 290, 670),
  p("AÑO", 375, 657, 413, 670),
  p("1990", 335, 678, 455, 700),
];

describe("zonas guiadas por el layout", () => {
  it("rótulos con errores de OCR", () => {
    expect(plano("NoMBRE:")).toBe("NOMBRE");
    expect(distancia("NOMERE", "NOMBRE")).toBe(1);
    const r = buscarRotulos([
      ...HOJA.filter((x) => x.texto !== "NOMBRE:"),
      p("nomBre:", 145, 319, 225, 331),
    ]);
    expect(r.nombre?.texto).toBe("nomBre:");
    expect(Object.keys(r).sort()).toEqual(["agregado", "anio", "curp", "edad", "nombre", "nss"]);
  });

  it("cada valor queda en su zona, relativa a su rótulo", () => {
    const zonas = zonasDeValores(HOJA, buscarRotulos(HOJA), 1240);
    expect(zonas.nss?.textoPrevio).toBe("9900000012 - 7");
    expect(zonas.agregado?.textoPrevio).toBe("1M1990OR");
    expect(zonas.apellidos?.textoPrevio).toBe("PRUEBA FICTICIO");
    expect(zonas.nombres?.textoPrevio).toBe("PACIENTE");
    expect(zonas.curp?.textoPrevio).toBe("PUFP900315HYNRCC08");
    expect(zonas.edad?.textoPrevio).toBe("0 2 1");
    expect(zonas.anio?.textoPrevio).toBe("1990");
    // El nombre se ensancha a lo esperado (un sello pudo partir el renglón).
    expect(zonas.apellidos!.rect.ancho).toBeGreaterThan(507 - 249);
  });

  it("rótulo pegado a su valor (como lo entrega PaddleOCR) se separa", () => {
    const [rotulo, valor] = separarRotulosPegados([p("EDAD:021", 550, 505, 650, 545)]);
    expect(rotulo).toMatchObject({ texto: "EDAD:", x0: 550 });
    expect(valor).toMatchObject({ texto: "021", x1: 650 });
    expect(valor.x0).toBeCloseTo(550 + (100 * 5) / 8);
    expect(separarRotulosPegados([p("PRUEBA", 1, 1, 2, 2)])).toHaveLength(1);
    expect(separarRotulosPegados([p("curp:", 1, 1, 2, 2)])).toHaveLength(1);
  });

  it("valores a la derecha: solo del mismo renglón y sin invadir el rótulo", () => {
    // Un título justo encima de CURP (caja alta, como la de PaddleOCR) no entra en su zona.
    const hoja = [
      ...HOJA.filter((x) => x.texto !== "CURP:" && x.texto !== "PUFP900315HYNRCC08"),
      p("GENERALES", 211, 483, 321, 499),
      p("CURP:", 141, 512, 204, 536),
      p("PUFP900315HYNRCC08", 210, 512, 511, 536),
    ];
    const zonas = zonasDeValores(hoja, buscarRotulos(hoja), 1240);
    expect(zonas.curp?.textoPrevio).toBe("PUFP900315HYNRCC08");
    expect(zonas.curp!.rect.x).toBeGreaterThanOrEqual(204);
    expect(zonas.apellidos!.rect.x).toBeGreaterThanOrEqual(225);
  });

  it("dos lecturas se comparan sin signos ni espacios dobles", () => {
    expect(comparable("Prueba  Ficticio.")).toBe(comparable("PRUEBA FICTICIO"));
    expect(comparable("PRUEBAFICTICIO")).not.toBe(comparable("PRUEBA FICTICIO"));
  });

  it("sin encabezados legibles, NSS y agregado se ubican por su forma", () => {
    const sinEncabezados = HOJA.filter(
      (x) => !["No.", "SEG", "SOCIAL:", "AGREGADO", "MEDICO"].includes(x.texto),
    );
    const zonas = zonasDeValores(sinEncabezados, buscarRotulos(sinEncabezados), 1240);
    expect(zonas.nss?.origen).toBe("forma");
    expect(zonas.nss?.textoPrevio).toBe("9900000012 - 7");
    expect(zonas.agregado?.origen).toBe("forma");
  });
});

describe("recursos del OCR", () => {
  it("la versión de la carpeta es la de tesseract.js instalada", () => {
    const instalada = JSON.parse(
      readFileSync(
        new URL("../../../../node_modules/tesseract.js/package.json", import.meta.url),
        "utf8",
      ),
    ).version;
    expect(VERSION_OCR).toBe(instalada);
  });
});
