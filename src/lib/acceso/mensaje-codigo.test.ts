import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import {
  mensajeParaCompartir,
  revisarTelefono,
  telefonoLegible,
  tratamientoYPrimerNombre,
} from "./mensaje-codigo";

describe("mensaje para compartir un código (maqueta de Telegram, sección 3)", () => {
  it("tratamiento y primer nombre", () => {
    expect(tratamientoYPrimerNombre("Dra. Wendy Recién Llegada")).toBe("Dra. Wendy");
    expect(tratamientoYPrimerNombre("Dr  Mario  Esbozo")).toBe("Dr Mario");
    expect(tratamientoYPrimerNombre("Ana Uno")).toBe("Ana");
    expect(tratamientoYPrimerNombre("Enf. Zoe Ejemplo Mar")).toBe("Enf. Zoe");
  });

  it("código de alta: exactamente el texto de la maqueta", () => {
    expect(
      mensajeParaCompartir({
        nombre: "Dra. Wendy Recién Llegada",
        servicio: "Cirugía General",
        direccion: "https://entrar.ejemplo.mx/hgz-demo",
        codigo: "4829",
        tipo: "alta",
        venceEn: "2026-12-17T18:00:00Z",
        zona: ZONA_HORARIA,
        ahora: new Date("2026-12-10T16:00:00Z"),
      }),
    ).toBe(
      "Hola, Dra. Wendy. Para entrar a Argus de Cirugía General:\n" +
        "1. Abre entrar.ejemplo.mx/hgz-demo\n" +
        "2. Toca «Tengo un código» y escribe tu nombre\n" +
        "3. Tu código: 4829\n" +
        "Sirve una vez y vence el 17 dic. No lo compartas.",
    );
  });

  it("código de PIN nuevo: «Olvidé mi PIN» y 10 minutos", () => {
    const texto = mensajeParaCompartir({
      nombre: "Dr. Héctor Supuesto Río",
      servicio: "Cirugía General",
      direccion: "entrar.ejemplo.mx/hgz-demo",
      codigo: "7304",
      tipo: "pin",
      venceEn: "2026-12-10T16:10:00Z",
      zona: ZONA_HORARIA,
    });
    expect(texto.split("\n")).toEqual([
      "Hola, Dr. Héctor. Para entrar a Argus de Cirugía General:",
      "1. Abre entrar.ejemplo.mx/hgz-demo",
      "2. Toca «Olvidé mi PIN» y escribe tu nombre",
      "3. Tu código: 7304",
      "Sirve una vez y dura 10 minutos.",
    ]);
  });

  it("teléfono: 10 números exactos, con o sin +52", () => {
    expect(revisarTelefono("999 555 0177")).toEqual({ ok: true, telefono: "9995550177" });
    expect(revisarTelefono("+52 (999) 555-0177")).toEqual({ ok: true, telefono: "9995550177" });
    expect(revisarTelefono("")).toEqual({ ok: true, telefono: null });
    expect(revisarTelefono("999 555 017")).toEqual({ ok: false, error: "Falta 1 número." });
    expect(revisarTelefono("999 555 01")).toEqual({ ok: false, error: "Faltan 2 números." });
    expect(revisarTelefono("999 555 01777")).toEqual({ ok: false, error: "Sobra 1 número." });
    expect(revisarTelefono("999-ABC")).toEqual({ ok: false, error: "Solo números." });
    expect(telefonoLegible("9995550177")).toBe("999 555 0177");
  });
});
