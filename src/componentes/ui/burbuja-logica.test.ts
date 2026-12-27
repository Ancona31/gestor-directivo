import { describe, expect, it } from "vitest";
import {
  anclaVisible,
  posicionarBurbuja,
  RETARDO_BURBUJA_MS,
  siguienteEstado,
  sinPrefijoFalta,
  type EstadoBurbuja,
  type EventoBurbuja,
} from "./burbuja-logica";

const caja = (left: number, top: number, ancho: number, alto: number) => ({
  left,
  top,
  right: left + ancho,
  bottom: top + alto,
});
const VENTANA = { ancho: 1280, alto: 800 };

describe("burbuja de los íconos (punto 32 del 2 dic)", () => {
  it("asoma a medio segundo", () => {
    expect(RETARDO_BURBUJA_MS).toBe(500);
  });

  it("el cursor o el foco la asoman y al irse se va; el clic la deja fija hasta tocar fuera o Esc", () => {
    const pasar = (inicio: EstadoBurbuja, ...eventos: EventoBurbuja[]) =>
      eventos.reduce(siguienteEstado, inicio);
    expect(pasar("cerrada", "asomar")).toBe("flotante");
    expect(pasar("cerrada", "asomar", "salir")).toBe("cerrada");
    // Clic sin esperar el retardo (o con el dedo): fija.
    expect(pasar("cerrada", "tocar")).toBe("fija");
    // Clic sobre la que ya asomó: fija; salir con el cursor ya no la cierra.
    expect(pasar("cerrada", "asomar", "tocar", "salir")).toBe("fija");
    expect(pasar("fija", "asomar")).toBe("fija");
    // Otro clic en el ícono, tocar fuera o Esc la cierran.
    expect(pasar("fija", "tocar")).toBe("cerrada");
    expect(pasar("fija", "cerrar")).toBe("cerrada");
    expect(pasar("flotante", "cerrar")).toBe("cerrada");
  });

  it("va debajo de la fila, sin taparla; encima si no cabe; recorrida en los bordes", () => {
    const fila = caja(0, 300, 1280, 40);
    const ancla = caja(600, 310, 16, 16);
    const abajo = posicionarBurbuja(ancla, fila, { ancho: 200, alto: 60 }, VENTANA);
    expect(abajo).toMatchObject({ lado: "abajo", top: 346 });
    expect(abajo.top).toBeGreaterThanOrEqual(fila.bottom);
    expect(abajo.left).toBe(608 - 100);
    expect(abajo.flecha).toBe(100);

    const filaAlPie = caja(0, 740, 1280, 40);
    const arriba = posicionarBurbuja(
      caja(600, 750, 16, 16),
      filaAlPie,
      { ancho: 200, alto: 60 },
      VENTANA,
    );
    expect(arriba.lado).toBe("arriba");
    expect(arriba.top + 60).toBeLessThanOrEqual(filaAlPie.top);

    // Ícono pegado al borde derecho: la burbuja entra completa y la flecha sigue al ícono.
    const borde = posicionarBurbuja(
      caja(1266, 310, 12, 12),
      fila,
      { ancho: 240, alto: 60 },
      VENTANA,
    );
    expect(borde.left + 240).toBeLessThanOrEqual(1280 - 8);
    expect(borde.flecha).toBeGreaterThan(200);
    const izquierda = posicionarBurbuja(
      caja(2, 310, 12, 12),
      fila,
      { ancho: 240, alto: 60 },
      VENTANA,
    );
    expect(izquierda.left).toBe(8);

    // Una fila tan alta que no deja sitio: junto al ícono.
    const alta = caja(0, 20, 1280, 770);
    const junto = posicionarBurbuja(
      caja(600, 100, 16, 16),
      alta,
      { ancho: 200, alto: 60 },
      VENTANA,
    );
    expect(junto).toMatchObject({ lado: "abajo", top: 122 });
  });

  it("sobre una tarjeta abre hacia arriba del ícono y, si no cabe, como siempre", () => {
    const tarjeta = caja(100, 300, 200, 80);
    const medida = { ancho: 200, alto: 60 };
    const icono = caja(180, 310, 18, 18);
    expect(posicionarBurbuja(icono, tarjeta, medida, VENTANA, { haciaArriba: true })).toMatchObject(
      { lado: "arriba", top: 310 - 6 - 60 },
    );
    const alTope = caja(100, 20, 200, 80);
    expect(
      posicionarBurbuja(caja(180, 30, 18, 18), alTope, medida, VENTANA, { haciaArriba: true }),
    ).toMatchObject({ lado: "abajo", top: 106 });
  });

  it("si el ícono sale de la vista al desplazar, no se queda huérfana", () => {
    expect(anclaVisible(caja(10, 10, 16, 16), VENTANA)).toBe(true);
    expect(anclaVisible(caja(10, -40, 16, 16), VENTANA)).toBe(false);
    expect(anclaVisible(caja(10, 820, 16, 16), VENTANA)).toBe(false);
  });

  it("texto limpio: «Le falta» y la lista sin repetir «Falta»", () => {
    expect(
      ["Falta hemoglobina", "Falta tiempo de protrombina", "Faltan laboratorios actualizados"].map(
        sinPrefijoFalta,
      ),
    ).toEqual(["hemoglobina", "tiempo de protrombina", "laboratorios actualizados"]);
    expect(sinPrefijoFalta("Falta el resultado de laboratorios")).toBe("resultado de laboratorios");
    expect(sinPrefijoFalta("Glucosa > 200 mg/dL")).toBe("Glucosa > 200 mg/dL");
    expect(sinPrefijoFalta("Falta")).toBe("Falta");
  });
});
