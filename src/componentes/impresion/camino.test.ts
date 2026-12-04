import { describe, expect, it } from "vitest";
import { caminoDeEntrega, esAppleTactil, sinVentanasUtiles, type Entorno } from "./camino";

/** Aparatos como se presentan a la página (datos de cada navegador, no de la app). */
const BASE: Omit<Entorno, "telefono"> = {
  compartirArchivos: false,
  puntosTactiles: 0,
  plataforma: "",
  standalone: false,
};
const aparato = (e: Partial<Entorno>): Entorno => ({ ...BASE, telefono: false, ...e });

// iPadOS 13+ en Safari: «MacIntel» como un Mac, pero con pantalla táctil.
const IPAD = { plataforma: "MacIntel", puntosTactiles: 5, compartirArchivos: true };
const IPHONE = { plataforma: "iPhone", puntosTactiles: 5, compartirArchivos: true };
const MAC_SAFARI = { plataforma: "MacIntel", puntosTactiles: 0, compartirArchivos: true };
const MAC_CHROME = { plataforma: "macOS", puntosTactiles: 0, compartirArchivos: true };
// Edge en una PC con pantalla táctil (Windows también comparte archivos).
const PC_TACTIL = { plataforma: "Windows", puntosTactiles: 10, compartirArchivos: true };
const PC = { plataforma: "Win32", puntosTactiles: 0, compartirArchivos: false };
const ANDROID_TABLETA = { plataforma: "Android", puntosTactiles: 5, compartirArchivos: true };

describe("caminoDeEntrega", () => {
  it("iPad en Safari, parado o acostado (no es teléfono): la hoja de compartir", () => {
    expect(caminoDeEntrega(aparato(IPAD))).toBe("compartir");
  });

  it("iPad con la app instalada (pantalla de inicio): la hoja de compartir", () => {
    expect(caminoDeEntrega(aparato({ ...IPAD, standalone: true }))).toBe("compartir");
  });

  it("iPad que se presenta como «iPad» (modo móvil pedido a mano): compartir", () => {
    expect(caminoDeEntrega(aparato({ ...IPAD, plataforma: "iPad" }))).toBe("compartir");
  });

  it("iPad instalado sin hoja de compartir archivos (iPadOS viejo): abrir, nunca window.print", () => {
    expect(caminoDeEntrega(aparato({ ...IPAD, compartirArchivos: false, standalone: true }))).toBe(
      "abrir",
    );
  });

  it("iPad en Safari sin hoja de compartir archivos: el diálogo de impresión", () => {
    expect(caminoDeEntrega(aparato({ ...IPAD, compartirArchivos: false }))).toBe("imprimir");
  });

  it("iPhone: igual que antes (compartir; sin hoja, abrir)", () => {
    expect(caminoDeEntrega(aparato({ ...IPHONE, telefono: true }))).toBe("compartir");
    expect(caminoDeEntrega(aparato({ ...IPHONE, telefono: true, standalone: true }))).toBe(
      "compartir",
    );
    expect(caminoDeEntrega(aparato({ ...IPHONE, telefono: true, compartirArchivos: false }))).toBe(
      "abrir",
    );
  });

  it("Mac (Safari o Chrome, que también comparten): el diálogo de impresión", () => {
    expect(caminoDeEntrega(aparato(MAC_SAFARI))).toBe("imprimir");
    expect(caminoDeEntrega(aparato(MAC_CHROME))).toBe("imprimir");
    // App instalada en el Dock de macOS: también imprime.
    expect(caminoDeEntrega(aparato({ ...MAC_SAFARI, standalone: true }))).toBe("imprimir");
  });

  it("PC con Edge o Chrome, táctil o no: el diálogo de impresión", () => {
    expect(caminoDeEntrega(aparato(PC_TACTIL))).toBe("imprimir");
    expect(caminoDeEntrega(aparato({ ...PC_TACTIL, standalone: true }))).toBe("imprimir");
    expect(caminoDeEntrega(aparato(PC))).toBe("imprimir");
    expect(caminoDeEntrega(aparato({ plataforma: "Linux x86_64" }))).toBe("imprimir");
  });

  it("ventana angosta en la PC: lo de siempre (decide la distribución de teléfono)", () => {
    expect(caminoDeEntrega(aparato({ ...PC_TACTIL, telefono: true }))).toBe("compartir");
    expect(caminoDeEntrega(aparato({ ...PC, telefono: true }))).toBe("abrir");
  });

  it("tableta Android con hoja de compartir: compartir; sin ella, el diálogo", () => {
    expect(caminoDeEntrega(aparato(ANDROID_TABLETA))).toBe("compartir");
    expect(caminoDeEntrega(aparato({ ...ANDROID_TABLETA, compartirArchivos: false }))).toBe(
      "imprimir",
    );
  });
});

describe("esAppleTactil y sinVentanasUtiles", () => {
  it("distingue el iPad de un Mac por la pantalla táctil", () => {
    expect(esAppleTactil(IPAD)).toBe(true);
    expect(esAppleTactil(MAC_SAFARI)).toBe(false);
    expect(esAppleTactil({ plataforma: "MacIntel", puntosTactiles: 1 })).toBe(false);
    expect(esAppleTactil(IPHONE)).toBe(true);
    expect(esAppleTactil(PC_TACTIL)).toBe(false);
  });

  it("solo la app instalada de iPad o iPhone deja sin ventanas útiles", () => {
    expect(sinVentanasUtiles({ ...IPAD, standalone: true })).toBe(true);
    expect(sinVentanasUtiles({ ...IPHONE, standalone: true })).toBe(true);
    expect(sinVentanasUtiles({ ...IPAD, standalone: false })).toBe(false);
    expect(sinVentanasUtiles({ ...MAC_SAFARI, standalone: true })).toBe(false);
    expect(sinVentanasUtiles({ ...PC_TACTIL, standalone: true })).toBe(false);
  });
});
