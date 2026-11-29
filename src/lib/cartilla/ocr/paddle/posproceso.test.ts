import { describe, expect, it } from "vitest";
import diccionario from "./diccionario-latin.json";
import {
  anchoReconocimiento,
  cajasDeMapa,
  caracterDe,
  decodificarCtc,
  dimensionesDeteccion,
  indicesPermitidos,
  insertarEspacios,
  palabrasDeRenglon,
  tensorDeteccion,
  tensorReconocimiento,
  type CaracterCtc,
} from "./posproceso";

const DIC = diccionario as string[];
const CLASES = DIC.length + 2; // blanco + diccionario + espacio = 838, como el modelo

/** Fila [T, C] con un índice "ganador" por paso (probabilidad p). */
function filaCtc(indices: number[], p = 0.9): Float32Array {
  const f = new Float32Array(indices.length * CLASES).fill((1 - p) / (CLASES - 1));
  indices.forEach((k, t) => (f[t * CLASES + k] = p));
  return f;
}
const idx = (c: string) => (c === " " ? DIC.length + 1 : DIC.indexOf(c) + 1);

describe("diccionario latino de PP-OCRv5", () => {
  it("tiene 836 caracteres y la salida del modelo 838 clases", () => {
    expect(DIC).toHaveLength(836);
    expect(DIC.slice(0, 10).join("")).toBe("0123456789");
    expect(DIC).toContain("Ñ");
    expect(caracterDe(DIC.length + 1, DIC)).toBe(" ");
  });
});

describe("detección", () => {
  it("lado mayor ≤ 960 y múltiplos de 32", () => {
    expect(dimensionesDeteccion(1240, 1660)).toEqual({ ancho: 704, alto: 960 });
    expect(dimensionesDeteccion(300, 200)).toEqual({ ancho: 288, alto: 192 });
    const t = tensorDeteccion({ ancho: 64, alto: 32, datos: new Uint8Array(64 * 32).fill(255) });
    expect(t.dims).toEqual([1, 3, 32, 64]);
    // Blanco normalizado (BGR, ImageNet): (1 − 0.406) / 0.225 en el canal azul.
    expect(t.datos[0]).toBeCloseTo((1 - 0.406) / 0.225, 4);
  });

  it("cajas del mapa: umbral, promedio, expansión y orden de lectura", () => {
    const W = 100;
    const H = 40;
    const mapa = new Float32Array(W * H);
    const pintar = (x0: number, y0: number, x1: number, y1: number, p: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mapa[y * W + x] = p;
    };
    pintar(60, 5, 90, 10, 0.9); // segunda palabra del renglón 1
    pintar(10, 5, 40, 10, 0.9); // primera palabra del renglón 1
    pintar(10, 25, 50, 30, 0.9); // renglón 2
    pintar(70, 28, 72, 29, 0.9); // ruido diminuto: se descarta
    pintar(80, 30, 95, 36, 0.4); // probabilidad baja: se descarta
    const cajas = cajasDeMapa(mapa, W, H);
    expect(cajas).toHaveLength(3);
    expect(cajas[0].x0).toBeLessThan(10);
    expect(cajas[1].x0).toBeLessThan(60);
    expect(cajas[1].x0).toBeGreaterThan(50);
    expect(cajas[2].y0).toBeGreaterThan(15);
  });
});

describe("reconocimiento", () => {
  it("ancho de entrada proporcional al alto 48, múltiplo de 8", () => {
    expect(anchoReconocimiento(200, 48)).toBe(200);
    expect(anchoReconocimiento(100, 24)).toBe(200);
    expect(anchoReconocimiento(5, 48)).toBe(32);
    const { tensor, anchos } = tensorReconocimiento([
      { ancho: 100, alto: 24, datos: new Uint8Array(2400).fill(255) },
      { ancho: 40, alto: 24, datos: new Uint8Array(960).fill(0) },
    ]);
    expect(anchos).toEqual([200, 80]);
    expect(tensor.dims).toEqual([2, 3, 48, 200]);
  });

  it("CTC voraz: junta repetidos, quita blancos y respeta la lista blanca", () => {
    const pasos = [idx("9"), idx("9"), 0, idx("9"), idx("O"), 0, idx("-"), idx("7")];
    const fila = filaCtc(pasos);
    const libre = decodificarCtc(fila, pasos.length, CLASES, DIC);
    expect(libre.map((c) => c.texto).join("")).toBe("99O-7");
    // Con lista blanca de dígitos y guion, la "O" no puede salir: gana el blanco u otro dígito.
    const soloDigitos = decodificarCtc(
      fila,
      pasos.length,
      CLASES,
      DIC,
      indicesPermitidos("0123456789-", DIC),
    );
    expect(soloDigitos.map((c) => c.texto).join("")).not.toContain("O");
  });

  it("repone el espacio perdido entre palabras por el salto entre caracteres", () => {
    const c = (texto: string, t: number): CaracterCtc => ({
      texto,
      confianza: 0.99,
      desde: t,
      hasta: t,
    });
    const pegado = [..."PRUEBA"]
      .map((x, i) => c(x, i * 2))
      .concat([..."FICTICIO"].map((x, i) => c(x, 16 + i * 2)));
    expect(
      insertarEspacios(pegado)
        .map((x) => x.texto)
        .join(""),
    ).toBe("PRUEBA FICTICIO");
    const parejo = [..."PRUEBAFICTICIO"].map((x, i) => c(x, i * 2));
    expect(
      insertarEspacios(parejo)
        .map((x) => x.texto)
        .join(""),
    ).toBe("PRUEBAFICTICIO");
  });

  it("palabras con caja en la hoja y confianza por carácter", () => {
    const c = (texto: string, t: number, p = 0.95): CaracterCtc => ({
      texto,
      confianza: p,
      desde: t,
      hasta: t,
    });
    const palabras = palabrasDeRenglon(
      [c("N", 1), c("O", 2), c(" ", 4), c("7", 6, 0.4)],
      { x0: 100, y0: 50, x1: 180, y1: 70 },
      80,
    );
    expect(palabras.map((p) => p.text)).toEqual(["NO", "7"]);
    expect(palabras[1].symbols?.[0].confidence).toBeCloseTo(40);
    expect(palabras[0].bbox.x0).toBeGreaterThanOrEqual(100);
    expect(palabras[1].bbox.x1).toBeLessThanOrEqual(180);
  });
});
