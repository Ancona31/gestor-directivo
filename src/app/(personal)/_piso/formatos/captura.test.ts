import { describe, expect, it } from "vitest";
import type { RenglonMaterial } from "@/lib/dominio/formatos";
import {
  alternar,
  cambiarRenglon,
  conRenglonVacio,
  previasDeInterruptor,
  textoRegiones,
} from "./captura";

/**
 * m2 (hojas de impresión ordenadas): solo cambió cómo se ve la captura. Estas pruebas fijan que
 * cada toque escribe en el contenido lo mismo que la pantalla anterior (copiada abajo, tal cual),
 * así que el PDF sale idéntico.
 */

// ── La pantalla anterior, copiada de HojaSolicitud.tsx (97077e7) ─────────────────
const alternarAntes = <T>(lista: readonly T[], x: T): T[] =>
  lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x];

function renglonAntes(
  filas: RenglonMaterial[],
  maximo: number,
  i: number,
  campo: "clave" | "descripcion" | "cantidad",
  valor: string,
) {
  const con = filas.length < maximo ? [...filas, { descripcion: "" }] : filas;
  return Object.assign([...con], { [i]: { ...con[i], [campo]: valor } }).filter(
    (x) => x.descripcion || x.clave,
  );
}

describe("captura de las hojas (m2): mismo contenido que antes", () => {
  it("marcar y desmarcar estudios, regiones y proyecciones", () => {
    const pasos = ["Biometría hemática", "Química sanguínea", "Biometría hemática", "Grupo y Rh"];
    let antes: string[] = ["Tiempos de coagulación"];
    let ahora: string[] = ["Tiempos de coagulación"];
    for (const p of pasos) {
      antes = alternarAntes(antes, p);
      ahora = alternar(ahora, p);
      expect(ahora).toEqual(antes);
    }
    expect(ahora).toEqual(["Tiempos de coagulación", "Química sanguínea", "Grupo y Rh"]);
  });

  it("«Transfusiones previas»: el interruptor escribe lo mismo que «Sí» y «No»", () => {
    expect(previasDeInterruptor(true)).toBe("si");
    expect(previasDeInterruptor(false)).toBe("no");
  });

  it("renglones del vale: el vacío al final y lo que se descarta", () => {
    const filas: RenglonMaterial[] = [{ descripcion: "Clavo centromedular de fémur" }];
    expect(conRenglonVacio(filas, 18)).toEqual([...filas, { descripcion: "" }]);
    expect(
      conRenglonVacio([{ descripcion: "a" }, { descripcion: "b" }, { descripcion: "c" }], 3),
    ).toHaveLength(3);
    const casos: [number, "clave" | "descripcion" | "cantidad", string][] = [
      [0, "clave", "060.168"],
      [0, "cantidad", "1"],
      [1, "descripcion", "Tornillo de bloqueo 5.0"],
      [1, "cantidad", "2"],
      [1, "clave", ""],
      [0, "descripcion", ""],
    ];
    for (const [i, campo, valor] of casos) {
      expect(cambiarRenglon(conRenglonVacio(filas, 18), i, campo, valor)).toEqual(
        renglonAntes(filas, 18, i, campo, valor),
      );
    }
    // Escribir solo la cantidad en el renglón vacío no lo agrega (como antes).
    expect(cambiarRenglon(conRenglonVacio(filas, 18), 1, "cantidad", "3")).toEqual(filas);
  });

  it("el renglón de la región dice las elegidas en el orden del original", () => {
    expect(textoRegiones(["huesos", "craneo", "torax"])).toBe("Cráneo, Tórax PA, Huesos");
    expect(textoRegiones([])).toBe("");
  });
});
